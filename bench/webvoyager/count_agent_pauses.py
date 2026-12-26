"""Counts the seconds of pauses that agents wrote into their browser calls, from the calls.jsonl files of a run.

python3 count_agent_pauses.py RUN_FOLDER prints one line per tool and task. "least" skips pauses in branches and counts a
loop once when it can end early. "most" counts every branch, loop round and helper call in full. A loop
whose number of rounds is not in the code counts once. Neither is longer than the call took.
"""
import ast, collections, json, pathlib, re, sys

CLOSING = {"(": ")", "{": "}", "[": "]"}


def pauses_in_python(code):
    """(least, most) seconds of sleep in the Python code of one Browser Use call."""
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return 0, 0
    helpers = {n.name: n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef)}
    list_lengths = {n.targets[0].id: len(n.value.elts) for n in ast.walk(tree)
                    if isinstance(n, ast.Assign) and len(n.targets) == 1 and isinstance(n.targets[0], ast.Name) and isinstance(n.value, (ast.List, ast.Tuple))}
    running, arguments = [], []

    def number(node):
        if arguments and isinstance(node, ast.Name):
            node = arguments[-1].get(node.id, node)
        return node.value if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) else None

    def rounds(iterated):
        if isinstance(iterated, (ast.List, ast.Tuple)):
            return len(iterated.elts)
        if isinstance(iterated, ast.Name):
            return list_lengths.get(iterated.id)
        if isinstance(iterated, ast.Call) and getattr(iterated.func, "id", "") == "range":
            limits = [number(a) for a in iterated.args]
            return None if None in limits else len(range(*map(int, limits)))
        if isinstance(iterated, ast.Call) and getattr(iterated.func, "id", "") == "enumerate":
            return rounds(iterated.args[0])
        return None

    def seconds(node):
        if isinstance(node, ast.FunctionDef):
            return 0, 0
        least = most = 0
        if isinstance(node, ast.Call):
            name = getattr(node.func, "attr", None) or getattr(node.func, "id", "")
            helper = helpers.get(name)
            if helper and name not in running:
                names, defaults = [a.arg for a in helper.args.args], helper.args.defaults
                running.append(name)
                arguments.append({**dict(zip(names[len(names) - len(defaults):], defaults)), **dict(zip(names, node.args)), **{k.arg: k.value for k in node.keywords}})
                for part in helper.body:
                    low, high = seconds(part)
                    least, most = least + low, most + high
                arguments.pop(), running.pop()
            elif name in ("sleep", "wait") and node.args:
                least = most = number(node.args[0]) or 0
        for field, value in ast.iter_fields(node):
            for child in value if isinstance(value, list) else [value]:
                if not isinstance(child, ast.AST):
                    continue
                low, high = seconds(child)
                if isinstance(node, (ast.For, ast.While)) and field == "body":
                    count = rounds(node.iter) if isinstance(node, ast.For) else None
                    high *= count or 1
                    if count and not any(isinstance(n, ast.Break) for n in ast.walk(node)):
                        low *= count
                if isinstance(node, ast.If) and field in ("body", "orelse"):
                    low = 0
                least, most = least + low, most + high
        return least, most

    return seconds(tree)


def closing_bracket(code, start):
    """Index of the bracket that closes the one at `start`. Brackets in strings do not count."""
    expected, quote, i = [], None, start
    while i < len(code):
        c = code[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == quote:
                quote = None
        elif c in "'\"`":
            quote = c
        elif c in CLOSING:
            expected.append(CLOSING[c])
        elif expected and c == expected[-1]:
            expected.pop()
            if not expected:
                return i
        i += 1
    return len(code)


def items_in_js_list(literal):
    """How many items a JavaScript list literal has."""
    count, item, i = 0, False, 1
    while i < len(literal) - 1:
        c = literal[i]
        if c in CLOSING:
            i, item = closing_bracket(literal, i), True
        elif c in "'\"`":
            i, item = re.compile(r"(?:\\.|[^\\" + c + "])*" + c).match(literal, i + 1).end() - 1, True
        elif c == ",":
            count, item = count + item, False
        elif not c.isspace():
            item = True
        i += 1
    return count + item


def pauses_in_javascript(code):
    """(least, most) seconds of pauses in the JavaScript of one Playwright MCP call."""
    loops = []
    for m in re.finditer(r"\bfor\s*(?:await\s*)?\(", code):
        end = closing_bracket(code, m.end() - 1)
        head, start = code[m.end():end], end + 1
        while start < len(code) and code[start].isspace():
            start += 1
        stop = closing_bracket(code, start) if code[start:start + 1] == "{" else (code.find(";", start) if code.find(";", start) > 0 else len(code))
        count = None
        if counted := re.search(r"(\w+)\s*=\s*(\d+)[^;]*;\s*\1\s*(<=?)\s*(\d+)", head):
            count = int(counted[4]) - int(counted[2]) + (counted[3] == "<=")
        elif over := re.search(r"\bof\s*(\[|\w+)", head):
            if over[1] == "[":
                count = items_in_js_list(head[over.start(1):closing_bracket(head, over.start(1)) + 1])
            elif named := re.search(r"\b" + re.escape(over[1]) + r"\s*=\s*\[", code):
                count = items_in_js_list(code[named.end() - 1:closing_bracket(code, named.end() - 1) + 1])
        ends_early = "&&" in head or bool(re.search(r"\b(break|return)\b", code[start:stop]))
        loops.append((start, stop, count, ends_early))
    least = most = 0
    for m in re.finditer(r"(?:setTimeout\([^,]*,|waitForTimeout\()\s*(\d+)\)", code):
        low = high = int(m[1]) / 1000
        for start, stop, count, ends_early in loops:
            if start <= m.start() < stop and count is not None:
                high *= count
                low *= 1 if ends_early else count
        least, most = least + low, most + high
    return least, most


def pauses_in_call(tool, tool_input):
    """(least, most) seconds of pauses that an agent asked for in one call."""
    if tool == "turbotab":
        waits = sum(int(ms) for ms in re.findall(r"(?m)^\s*wait (\d+)\s*$", tool_input.get("steps", ""))) / 1000
        return waits, waits
    if tool == "browser-use":
        return pauses_in_python(tool_input.get("code", ""))
    least, most = pauses_in_javascript("\n".join(str(v) for v in tool_input.values()))
    waits = float(tool_input.get("time") or 0)
    return least + waits, most + waits


def pauses_per_task(run_folder):
    """Seconds of pauses as {(tool, task): [least, most, calls with a pause]}."""
    totals = collections.defaultdict(lambda: [0, 0, 0])
    for file in pathlib.Path(run_folder).glob("*/calls.jsonl"):
        tool = re.sub(r"-\d+$", "", file.parent.name)
        for line in file.read_text().splitlines():
            call = json.loads(line)
            least, most = (min(s, call["ms"] / 1000) for s in pauses_in_call(tool, call["input"]))
            total = totals[tool, call["task"]]
            total[0], total[1], total[2] = total[0] + least, total[1] + most, total[2] + (most > 0)
    return totals


if __name__ == "__main__":
    for (tool, task), (least, most, calls) in sorted(pauses_per_task(sys.argv[1]).items()):
        print(f"{tool} {task} least {least:.1f} most {most:.1f} calls with a pause {calls}")

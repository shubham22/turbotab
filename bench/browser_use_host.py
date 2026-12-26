"""Runs browser-use in its own process, with the same JSON lines protocol as driver_host.mjs.

`current` is browser-use 1.0 with the `bu` helpers of its ultrafast mode. `classic` is the 0.13 line.
"""

import asyncio
import json
import logging
import os
import sys
import time

CHROME = os.environ['BENCH_BROWSER']

# The roles a step can act on, as in drivers/mcp_tool_client.mjs.
ROLES_OF_STEP = {
	'type': ('textbox', 'searchbox', 'combobox'),
	'select': ('combobox', 'select', 'listbox'),
	'check': ('checkbox',),
	'click': ('button', 'link', 'checkbox', 'menuitemradio', 'menuitem', 'option'),
}


class CurrentBrowserUseDriver:
	"""browser-use 1.0. Steps run in one Python call and the state is printed after them."""

	async def start(self):
		from browser_use import Browser

		self.browser = Browser('chromium', headless=True, executable_path=CHROME)
		os.environ.update(await self.browser.start())
		from browser_harness import helpers

		from browser_use import ax

		self.helpers = helpers
		self.bu = ax.AxHelpers(helpers.cdp, log=lambda _line: None)
		self.shown = {'max': 10**9} if 'BENCH_WHOLE_PAGES' in os.environ else {}

	async def open(self, url):
		self.helpers.goto_url(url)
		return self.bu.state(**self.shown)

	async def observe(self):
		return self.bu.state(**self.shown)

	def control_id(self, step):
		"""The id of the control of a step in the last printed state."""
		for i, (role, name) in self.bu.last.items():
			if name == step['name'] and role in ROLES_OF_STEP[step['do']]:
				return i
		raise LookupError(f'Benchmark driver found no control called {step["name"]}')

	async def act(self, steps):
		found = [self.control_id(s) for s in steps]
		for s, i in zip(steps, found):
			self.bu.type(i, s['text'], enter=s.get('enter', False)) if s['do'] in ('type', 'select') else self.bu.click(i)
		return self.bu.state(**self.shown)

	async def stop(self):
		await self.browser.stop()


class ClassicBrowserUseDriver:
	"""browser-use 0.13. One tool call per step, state without the default screenshot."""

	async def start(self):
		os.environ['BROWSER_USE_LOGGING_LEVEL'] = 'result'
		from browser_use import BrowserProfile, BrowserSession, Tools

		logging.disable(logging.WARNING)
		self.session = BrowserSession(browser_profile=BrowserProfile(
			executable_path=CHROME, args=['--use-mock-keychain'], headless=True, user_data_dir=None,
			enable_default_extensions=False, highlight_elements=False, dom_highlight_elements=False, captcha_solver=False,
		))
		await self.session.start()
		self.tools = Tools()

	async def open(self, url):
		await self.session.navigate_to(url)
		return await self.observe()

	async def observe(self):
		return (await self.session.get_browser_state_summary(include_screenshot=False)).dom_state.llm_representation()

	async def act(self, steps):
		nodes = await self.session.get_selector_map()
		for s in steps:
			i = next(i for i, n in nodes.items() if (n.attributes.get('name') == s['field'] if s.get('field') else n.get_all_children_text().strip() == s['name']))
			if s['do'] == 'type':
				result = await self.tools.input(index=i, text=s['text'], clear=True, browser_session=self.session)
			elif s['do'] == 'select':
				result = await self.tools.select_dropdown(index=i, text=s['text'], browser_session=self.session)
			else:
				result = await self.tools.click(index=i, browser_session=self.session)
			if result.error:
				raise RuntimeError(result.error)
		return await self.observe()

	async def stop(self):
		await self.session.kill()


async def serve_benchmark_operations():
	driver = {'current': CurrentBrowserUseDriver, 'classic': ClassicBrowserUseDriver}[sys.argv[1]]()
	for line in sys.stdin:
		message = json.loads(line)
		op, text, error = message['op'], '', None
		calls = {'current': 1, 'classic': len(message.get('steps') or [0])}[sys.argv[1]]
		started = time.perf_counter()
		try:
			if op == 'start':
				await driver.start()
				text = await driver.open(message['url'])
			elif op == 'open':
				text = await driver.open(message['url'])
			elif op == 'observe':
				text = await driver.observe()
			elif op == 'act':
				text = await driver.act(message['steps'])
			elif op == 'stop':
				await driver.stop()
		except Exception as e:
			error = f'{type(e).__name__}: {e}'
		out.write(json.dumps({'ms': (time.perf_counter() - started) * 1000, 'text': text, 'error': error, 'calls': calls}) + '\n')
		out.flush()
		if op == 'stop':
			os._exit(0)


out = os.fdopen(os.dup(1), 'w')
os.dup2(2, 1)  # The library prints to stdout. Keep the protocol stream clean.
asyncio.run(serve_benchmark_operations())

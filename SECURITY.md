# Security

TurboTab assumes that every page is hostile and that the model can be fooled by one. This page lists what TurboTab protects, how each protection works, and what it does not cover. The attacks in [tests/security_attacks.test.mjs](tests/security_attacks.test.mjs), [tests/secret_protection.test.mjs](tests/secret_protection.test.mjs), [tests/download_safety.test.mjs](tests/download_safety.test.mjs) and [tests/file_uploads.test.mjs](tests/file_uploads.test.mjs) run against a real Chrome. The two tests that try many routes out of the browser also have a control run, which proves that each route works when the protection is off.

## Report a problem

Please report security problems privately through GitHub's "Report a vulnerability" button. Do not open a public issue for them.

## What TurboTab protects

### Your network

A page cannot reach this machine, a private network or a cloud metadata address unless you allow it with `--allow-private`. Chrome's resolver refuses private names and addresses. Chrome's Local Network Access checks refuse private addresses behind public names for scripts, frames, workers and sockets.

With `--only`, nothing outside your list resolves. That covers page loads, redirects, images, frames, scripts, beacons, workers and WebSockets. TurboTab removes WebRTC from every page, because it can reach a private address past these checks.

### Your secrets

You give TurboTab a secret as `--secret NAME@HOST`. The model writes `secret "Password" NAME` and never sees the value. TurboTab checks the origin of the frame that holds the field, fills the field and shows it as `•••`. A page or frame that its site put into a sandbox gets no secret, because its content can come from anyone, for example from the sender of an email.

TurboTab removes the value from every answer when the page repeats it, also when it is percent-encoded, JSON-escaped, in other ASCII letter case, or broken over lines, paragraphs and table cells. At the start it refuses a secret that it could not hide well, which is one with fewer than 8 characters or with invisible characters or special blanks. While the page shows a secret as text, TurboTab takes no screenshot of it and does not save it as a file. Chrome receives only the few environment variables it needs, such as `HOME` and `PATH`, and never the secrets.

### Your files

A page can neither save a file on your computer nor get one from it until you name a folder on the command line.

With `--downloads DIR`, Chrome writes into a private folder inside `DIR`, and TurboTab moves each file out once it is whole. TurboTab puts a number in front of the name that the page chose and keeps only plain letters, digits, dots, hyphens and underscores of it. It never writes over a file or through a link. So a page cannot leave a file under an exact name that another program reads by itself, such as `CLAUDE.md` or `.npmrc`. It keeps no file from a private address that you did not allow, also when a public name leads there. It deletes unfinished files when it ends. After `kill -9` this takes up to 5 seconds. One browser saves at most 500 files and 5 GB.

With `--uploads DIR@HOST`, a page gets a file only when the agent uses the step `upload`. TurboTab checks the site of the very field that gets the file. It takes only plain files that lie directly in `DIR`, so hidden files, links, subfolders and paths that lead out of `DIR` count as missing. On any other site the agent does not even read which files there are. A sandboxed page or frame gets no file. While the agent works, no page can open a file window on your screen.

TurboTab refuses to start when the folders for downloads, uploads and a saved login are the same or lie in each other. Otherwise one site could get what another one sent.

### Your saved logins

`turbotab login` saves a login together with the hosts that you named with `--only`. Every run with that login reaches only those hosts, and other options can shorten the list but not extend it. A page or a fooled model cannot take the login to another site or send data to one.

Your user account is the only one that can open the folder, and TurboTab refuses a folder that others can open. It also refuses a folder that holds other files, so it cannot touch the profile of your own Chrome. The tests are in [tests/saved_login.test.mjs](tests/saved_login.test.mjs).

### The model's instructions

Text from a page arrives between `<page WORD>` and `</page WORD>`, where WORD is random for each answer, so a page cannot close the fence. Page titles, dialog messages and option names stay inside it. A page cannot write a line that looks like one of TurboTab's numbered controls.

TurboTab leaves out text that a person cannot see, such as transparent, tiny, off-screen or same-color text and invisible Unicode characters. The same rules apply to the names of buttons and links. [tests/hidden_text.test.mjs](tests/hidden_text.test.mjs) holds the tricks that TurboTab is tested against.

### The agent's clicks

TurboTab clicks a control only when the control or its label lies on top at that point, and no other control or frame inside it takes the click. For a control in a frame, TurboTab also checks that nothing in the page around it covers the frame, and that the frame feels the pointer at the right spot. Large shops draw a button as text and lay a transparent `input` over it, which takes the click. TurboTab clicks such a button when the input has no name or the name is part of the drawn text. TurboTab refuses to click in a frame that is turned or mirrored.

A click on a place in a screenshot has no name that says what it does. So it works only where a canvas or an SVG drawing lies, and TurboTab refuses it where a control such as a button, a link or a field lies on top, and also on a label or an embedded page. Any other element over the drawing gets the click, as it would from a person. TurboTab also refuses the click when the drawing is no longer where the screenshot showed it.

### Your computer

Chrome runs with its sandbox on, a new profile and no open port. TurboTab talks to it over a private pipe. When TurboTab ends, also by `kill -9`, Chrome ends and the profile is deleted, unless it belongs to a saved login. On a system that does not let Chrome build its sandbox, TurboTab stops with an error and never starts Chrome without it. The camera, microphone, location, clipboard and notifications are refused, and so are downloads without a folder for them.

A page cannot start another program on your computer. TurboTab blocks links to mail addresses, phone numbers, meeting apps and other programs, and tells the agent where such a link leads. Only the window of `turbotab login` can ask whether to open an app, because some sites need one for the sign-in. The tests are in [tests/other_programs.test.mjs](tests/other_programs.test.mjs).

TurboTab itself opens no socket. Its package file does not list the network capability, so the Blood compiler rejects code that uses one. It sends no telemetry.

TurboTab also stops Chrome from contacting Google by itself. Without that, Chrome describes forms to an autofill service, asks a service whether a typed password has leaked, and connects to Google's search page at the start. A test reads Chrome's network log after a sign-in to check this. Chrome still looks up names with the DNS provider of your computer. A Chrome that your organization manages still contacts Google's device management service, and TurboTab leaves that on.

## What TurboTab does not protect

- A page that navigates the whole tab to a public name with a private address sends that one request. TurboTab stops the page before the model reads the answer. `--only` closes this gap for names outside your list.
- Chrome does not say where a file came from when a link with a `download` attribute leads to the page's own site. If the name of that site leads to a private address by then, TurboTab saves the file.
- A script can make Chrome open a connection to a private address behind a public name. Chrome closes it before it sends a byte, but the page may learn from the timing that something answers there.
- The Local Network Access checks depend on the browser. We tested Chromium 149 and Google Chrome 159 on a Mac, and Google Chrome 159 and Debian's Chromium 156 on Linux. An older Chrome may lack them.
- Chrome does not check pages against Google Safe Browsing, because TurboTab turns off its requests to Google.
- Removing a secret from the answers protects against a page that repeats it, and not against a page that wants to hide it. TurboTab does not recognize a secret in base64, drawn on a canvas, cut into list items, headings, buttons, input fields or frames, or with accented letters in another case. When a page uses such a trick, TurboTab can also take a screenshot that shows the secret.
- TurboTab cannot read text in a closed shadow root, which a page can create so that no script reaches it. A screenshot still shows that text, also when it is a secret. A click on a place in a drawing can reach a button that such a root lays over it.
- A model can test a guess at a secret. It types the guess into a page, and TurboTab replaces the text only when the guess is right. This is practical for a value that is easy to guess, so use long random secrets.
- When a site redirects to an uncommon kind of app link or loads one in a frame, Chrome asks whether to open the app if you have it. The app does not start, because nobody sees the question without a window. But clicks no longer reach that page until the agent opens it again. TurboTab tells the agent this.
- If your organization manages Chrome with its own list of blocked addresses, Chrome uses that list in place of TurboTab's. Then a redirect to a mail address can start your mail program.
- A site that receives a secret or a file can do what it likes with it. Name only hosts you trust.
- A fooled model can upload any file of a folder to the host that you named for it. Keep only files there that this host may have.
- Nobody checks what a saved file holds, because Chrome's own check needs Google Safe Browsing. TurboTab removes secrets from the name of a file and not from its content. TurboTab never opens a saved file, and your agent should not run one. On a Mac, a file saved by Google Chrome or Chromium has the mark for files from the web, so macOS warns before it opens a program.
- The text of a PDF holds everything that the PDF counts as text, also words that a person cannot see on the page.
- An agent with a saved login can do what you can do on those hosts, such as post, buy or delete. A page on the same site can try to talk the model into it, and other people may have written that page. Use an account with few rights.
- The cookies of a saved login are not encrypted. TurboTab turns off Chrome's use of the system keychain, so any program that runs as your user can read them, and so can anyone with a backup of the folder. To end a login, sign out on the site and delete the folder.
- TurboTab still reads text that lies behind another layer, is hidden by a picture mask or an SVG filter, has the color of a picture behind it, uses a font without visible letters, or is cut off or scrolled out of its container. A person cannot see such text. It also reads white text on white when a dark `::before` or `::after` stands elsewhere in the same flex or grid box.
- A button that shows only an icon, a symbol or a count takes its name from the words that the page wrote for screen readers. A page can put any words there.
- TurboTab cannot see which elements a script listens to. A clickable part of a clickable card can look like plain text.
- A page can move another control under the pointer in the instant between TurboTab's check and the click.
- The fence tells the model which words come from a page. A model can still choose to follow them, so limit what it can reach with `--only`.
- Blood is pre-alpha, and its ownership checker has known gaps. TurboTab uses none of Blood's cryptography or TLS. Chrome does all networking.

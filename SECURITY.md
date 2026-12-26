# Security

TurboTab assumes that every page is hostile and that the model can be fooled by one. This page lists what TurboTab protects, how each protection works, and what it does not cover. The attacks in [tests/security_attacks.test.mjs](tests/security_attacks.test.mjs) and [tests/secret_protection.test.mjs](tests/secret_protection.test.mjs) run against a real Chrome. The two tests that try many routes out of the browser also have a control run, which proves that each route works when the protection is off.

## Report a problem

Please report security problems privately through GitHub's "Report a vulnerability" button. Do not open a public issue for them.

## What TurboTab protects

### Your network

A page cannot reach this machine, a private network or a cloud metadata address unless you allow it with `--allow-private`. Chrome's resolver refuses private names and addresses. Chrome's Local Network Access checks refuse private addresses behind public names for scripts, frames, workers and sockets.

With `--only`, nothing outside your list resolves. That covers page loads, redirects, images, frames, scripts, beacons, workers and WebSockets. TurboTab removes WebRTC from every page, because it can reach a private address past these checks.

### Your secrets

You give TurboTab a secret as `--secret NAME@HOST`. The model writes `secret "Password" NAME` and never sees the value. TurboTab checks the origin of the frame that holds the field, fills the field and shows it as `•••`.

TurboTab removes the value from every answer when the page repeats it, also when it is percent-encoded, JSON-escaped, in other ASCII letter case, or broken over lines, paragraphs and table cells. At the start it refuses a secret that it could not hide well, which is one with fewer than 8 characters or with invisible characters or special blanks. It refuses to take a screenshot while the page shows a secret as text. Chrome receives only the few environment variables it needs, such as `HOME` and `PATH`, and never the secrets.

### Your saved logins

`turbotab login` saves a login together with the hosts that you named with `--only`. Every run with that login reaches only those hosts, and other options can shorten the list but not extend it. A page or a fooled model cannot take the login to another site or send data to one.

Your user account is the only one that can open the folder, and TurboTab refuses a folder that others can open. It also refuses a folder that holds other files, so it cannot touch the profile of your own Chrome. The tests are in [tests/saved_login.test.mjs](tests/saved_login.test.mjs).

### The model's instructions

Text from a page arrives between `<page WORD>` and `</page WORD>`, where WORD is random for each answer, so a page cannot close the fence. Page titles, dialog messages and option names stay inside it. A page cannot write a line that looks like one of TurboTab's numbered controls.

TurboTab leaves out text that a person cannot see, such as transparent, tiny, off-screen or same-color text and invisible Unicode characters. The same rules apply to the names of buttons and links. [tests/hidden_text.test.mjs](tests/hidden_text.test.mjs) holds the tricks that TurboTab is tested against.

### The agent's clicks

TurboTab clicks a control only when the control or its label lies on top at that point, and no other control or frame inside it takes the click. For a control in a frame, TurboTab also checks that nothing in the page around it covers the frame, and that the frame feels the pointer at the right spot. There is one exception. Large shops draw a button as text and lay a transparent `input` over it, which takes the click. TurboTab clicks such a button when the input has no name or the name is part of the drawn text. TurboTab refuses to click in a frame that is turned or mirrored.

### Your computer

Chrome runs with its sandbox on, a new profile and no open port. TurboTab talks to it over a private pipe. When TurboTab ends, also by `kill -9`, Chrome ends and the profile is deleted, unless it belongs to a saved login. On a system that does not let Chrome build its sandbox, TurboTab stops with an error and never starts Chrome without it. Downloads are refused, and so are the camera, microphone, location, clipboard and notifications.

TurboTab itself opens no socket. Its package file does not list the network capability, so the Blood compiler rejects code that uses one. It sends no telemetry.

TurboTab also stops Chrome from contacting Google by itself. Without that, Chrome describes forms to an autofill service, asks a service whether a typed password has leaked, and connects to Google's search page at the start. A test reads Chrome's network log after a sign-in to check this. Chrome still looks up names with the DNS provider of your computer. A Chrome that your organization manages still contacts Google's device management service, and TurboTab leaves that on.

## What TurboTab does not protect

- A page that navigates the whole tab to a public name with a private address sends that one request. TurboTab stops the page before the model reads the answer. `--only` closes this gap for names outside your list.
- A script can make Chrome open a connection to a private address behind a public name. Chrome closes it before it sends a byte, but the page may learn from the timing that something answers there.
- The Local Network Access checks depend on the browser. We tested Chromium 149 and Google Chrome 159 on a Mac and Debian's Chromium 156 on Linux, and an older Chrome may lack them.
- Chrome does not check pages against Google Safe Browsing, because TurboTab turns off its requests to Google.
- Removing a secret from the answers protects against a page that repeats it, and not against a page that wants to hide it. TurboTab does not recognize a secret in base64, drawn on a canvas, cut into list items, headings, buttons, input fields or frames, or with accented letters in another case. When a page uses such a trick, TurboTab can also take a screenshot that shows the secret.
- TurboTab cannot read text in a closed shadow root, which a page can create so that no script reaches it. A screenshot still shows that text, also when it is a secret.
- A model can test a guess at a secret. It types the guess into a page, and TurboTab replaces the text only when the guess is right. This is practical for a value that is easy to guess, so use long random secrets.
- A site that receives a secret can do what it likes with it. Name only hosts you trust.
- An agent with a saved login can do what you can do on those hosts, such as post, buy or delete. A page on the same site can try to talk the model into it, and other people may have written that page. Use an account with few rights.
- The cookies of a saved login are not encrypted. TurboTab turns off Chrome's use of the system keychain, so any program that runs as your user can read them, and so can anyone with a backup of the folder. To end a login, sign out on the site and delete the folder.
- TurboTab still reads text that lies behind another layer, is hidden by a picture mask or an SVG filter, has the color of a picture behind it, uses a font without visible letters, or is cut off or scrolled out of its container. A person cannot see such text. It also reads white text on white when a dark `::before` or `::after` stands elsewhere in the same flex or grid box.
- A button that shows only an icon, a symbol or a count takes its name from the words that the page wrote for screen readers. A page can put any words there.
- TurboTab cannot see which elements a script listens to. A clickable part of a clickable card can look like plain text.
- A page can move another control under the pointer in the instant between TurboTab's check and the click.
- The fence tells the model which words come from a page. A model can still choose to follow them, so limit what it can reach with `--only`.
- Blood is pre-alpha, and its ownership checker has known gaps. TurboTab uses none of Blood's cryptography or TLS. Chrome does all networking.

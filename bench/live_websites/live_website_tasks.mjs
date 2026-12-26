// The tasks that every tool performs on live websites, one for each of 17 websites.

/** Without a result for this many milliseconds after the last step, the page is loaded again and the steps are repeated once. `ms` in the measurements includes this wait, and the published times leave it out. */
export const LOST_STEPS_AFTER_MS = 8000;
/** The pause after the page was loaded again. `ms` in the measurements includes it, and the published times leave it out. */
export const PAUSE_AFTER_RELOAD_MS = 1000;

/**
 * Each task opens `url` and sends its groups of `steps`. Controls of a later group only appear after the group before it.
 * `result` is text that the page shows only after the last step. `enter` presses Enter after typing.
 */
export const LIVE_WEBSITE_TASKS = [
  { site: 'Selenium test form', url: 'https://www.selenium.dev/selenium/web/web-form.html', result: 'Received!', steps: [[
    { do: 'type', name: 'Text input', text: 'Ada Lovelace' }, { do: 'type', name: 'Textarea', text: 'Please ring twice' }, { do: 'select', name: 'Dropdown (select)', text: 'Two' },
    { do: 'check', name: 'Default checkbox' }, { do: 'click', name: 'Submit' }]] },
  { site: 'httpbin order form', url: 'https://httpbin.org/forms/post', result: 'custtel', steps: [[
    { do: 'type', name: 'Customer name:', text: 'Ada Lovelace' }, { do: 'type', name: 'Telephone:', text: '555 0100' }, { do: 'type', name: 'E-mail address:', text: 'ada@example.com' },
    { do: 'check', name: 'Bacon' }, { do: 'click', name: 'Submit order' }]] },
  { site: 'Playwright TodoMVC', url: 'https://demo.playwright.dev/todomvc/', result: 'Mark all as complete', steps: [[{ do: 'type', name: 'What needs to be done?', text: 'Buy milk', enter: true }]] },
  { site: 'Hacker News search', url: 'https://hn.algolia.com/', result: 'Throw away your USB drive', steps: [[{ do: 'type', name: 'Search stories by title, url or author', text: 'my yc app dropbox' }]] },
  { site: 'Hugging Face', url: 'https://huggingface.co/models', result: 'google-bert/bert-base-multilingual-cased', steps: [[{ do: 'type', name: 'Filter by name', text: 'bert-base-multilingual-cased' }]] },
  { site: 'Books to Scrape', url: 'https://books.toscrape.com/', result: 'Full Moon over', steps: [[{ do: 'click', name: 'Travel' }]] },
  { site: 'Quotes to Scrape', url: 'https://quotes.toscrape.com/search.aspx', result: 'as though everything is a miracle', steps: [
    [{ do: 'select', name: 'Author', text: 'Albert Einstein' }], [{ do: 'select', name: 'Tag', text: 'miracles' }, { do: 'click', name: 'Search' }]] },
  // The page itself waits 5 seconds before it shows the result.
  { site: 'The Internet', url: 'https://the-internet.herokuapp.com/dynamic_loading/2', result: 'Hello World!', steps: [[{ do: 'click', name: 'Start' }]] },
  { site: 'Toolshop', url: 'https://practicesoftwaretesting.com/', result: 'Searched for:', steps: [[{ do: 'type', name: 'Search', text: 'saw' }, { do: 'click', name: 'Search' }]] },
  { site: 'Wikipedia', url: 'https://www.wikipedia.org/', result: 'Analytical Engine', steps: [[{ do: 'type', name: 'Search Wikipedia', text: 'Ada Lovelace', enter: true }]] },
  { site: 'Python documentation', url: 'https://docs.python.org/3/', result: 'Search finished', steps: [[{ do: 'type', name: 'Quick search', text: 'gather' }, { do: 'click', name: 'Go' }]] },
  { site: 'Go packages', url: 'https://pkg.go.dev/', result: 'gopkg.in/yaml', steps: [[{ do: 'type', name: 'Search packages or symbols', text: 'yaml', enter: true }]] },
  { site: 'Node.js', url: 'https://nodejs.org/en', result: 'Introduction to Node.js', steps: [[{ do: 'click', name: 'Learn' }]] },
  { site: 'RFC Editor', url: 'https://www.rfc-editor.org/', result: 'HTTP Semantics', steps: [[{ do: 'type', name: 'Find an RFC (number, subseries, title, author, etc.)', text: '9110' }, { do: 'click', name: 'Submit search' }]] },
  { site: 'React documentation', url: 'https://react.dev/', result: 'You will learn', steps: [[{ do: 'click', name: 'Learn React' }]] },
  { site: 'Can I use', url: 'https://caniuse.com/', result: 'CSS Flexible Box Layout Module', steps: [[{ do: 'type', name: 'Search', text: 'flexbox' }]] },
  { site: 'GitHub Trending', url: 'https://github.com/trending', result: 'stars this week', steps: [[{ do: 'click', name: 'Date range: Today' }], [{ do: 'click', name: 'This week' }]] },
];

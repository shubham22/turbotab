// The tasks every tool performs. A task counts only when the text the agent sees is right and the server agrees.
const order = { name: 'Ada Lovelace', email: 'ada@example.com', street: '12 Analytical Way', city: 'London', country: 'Canada', date: '', ship: 'standard', terms: 'on' };

/** Each task opens `page`, performs `steps`, and is done when `isDone` accepts the text and the server state. */
export const BENCHMARK_TASKS = {
  // The server takes 80 ms to answer.
  cart: { page: '/shop.html', steps: [{ do: 'click', name: 'Add Canvas tent' }], isDone: text => text.includes('Cart has 1 items') },
  // The page waits 250 ms after the last key, then the server takes 100 ms.
  search: { page: '/shop.html', steps: [{ do: 'type', name: 'Search', text: 'tent' }], isDone: text => /\b2 products/.test(text) },
  // Seven controls, then the server takes 80 ms.
  checkout: {
    page: '/checkout.html',
    steps: [
      { do: 'type', name: 'Full name', field: 'name', text: order.name }, { do: 'type', name: 'Email', field: 'email', text: order.email },
      { do: 'type', name: 'Street', field: 'street', text: order.street }, { do: 'type', name: 'City', field: 'city', text: order.city },
      { do: 'select', name: 'Country', field: 'country', text: order.country }, { do: 'check', name: 'I accept the terms', field: 'terms' }, { do: 'click', name: 'Place order' },
    ],
    isDone: (text, server) => text.includes('Order 1001 placed for Ada Lovelace') && JSON.stringify(server.orders) === JSON.stringify([order]),
  },
  // A table of 5,000 rows. The total appears two frames after the click.
  table: { page: '/table.html', steps: [{ do: 'click', name: 'Refresh totals' }], isDone: text => text.includes('Total 249325.00') },
};

/** How many of the 5,000 rows of pages/table.html a text holds with their account, city, amount and link, in the order of the page. */
export function countCompleteRows(text) {
  const cities = ['Oslo', 'Lima', 'Pune', 'Kyoto', 'Porto', 'Quito']; let complete = 0, at = 0;
  for (let i = 0; i < 5000; i++) {
    const start = text.indexOf(`Account ${1000 + i}`, at), next = text.indexOf(`Account ${1001 + i}`, start), row = text.slice(start, next < 0 ? undefined : next);
    if (start < 0) continue;
    if ([cities[i % 6], String((i * 37 % 9973) / 100), 'Open'].every(part => row.includes(part))) complete++;
    at = start + 1;
  }
  return complete;
}

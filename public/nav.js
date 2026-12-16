// The front page's menu: shows one page at a time, chosen by the address after #. Hidden pages keep their state.
const pages = Array.from(document.querySelectorAll('section[data-page]'));
const links = Array.from(document.querySelectorAll('.side a:not(.brand)'));

function show() {
  const wanted = location.hash.slice(1);
  const name = pages.some((p) => p.dataset.page === wanted) ? wanted : 'realms';
  for (const p of pages) p.hidden = p.dataset.page !== name;
  for (const a of links) a.hash === '#' + name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  scrollTo(0, 0);
}
addEventListener('hashchange', show);
show();

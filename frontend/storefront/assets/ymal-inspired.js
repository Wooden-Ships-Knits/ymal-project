/*
 * YMAL — Inspired By Your Views.
 *
 * Builds a row from what the shopper has been looking at LATELY: the first 4
 * Featured products of each of their last 5 products viewed in the past 30
 * days, minus anything they have already viewed or put in the cart.
 *
 *   history (localStorage, written by the Recently Viewed recorder)
 *     -> last 5 viewed within the window, not counting the product on this page
 *     -> /products/<h>?view=ymal-ibyv   first 4 that would appear in its YMAL row
 *     -> drop viewed + in cart + this product
 *     -> rank: recommended by several views first, then the latest view's best
 *        pick, the view before's best pick, and so on
 *     -> one colorway per style
 *     -> /products/<h>?view=ymal-block  the theme's own product card
 *     -> "Because you viewed <title>" under each card
 *
 * WHY THIS PRODUCT IS NOT A SOURCE. On a product page the recorder has just
 * added it to the history, so it would always be one of the last 5. Its
 * Featured top 4 is exactly what the YMAL row on the same page already shows,
 * and repeating those products a scroll later adds nothing.
 *
 * WHY A WINDOW. The history is kept for as long as the browser keeps it, and
 * every entry carries the time it was viewed. Before the window, a sweater
 * opened four months ago fed the row exactly as much as one opened a minute
 * ago - and because Featured stays inside the source's season, it brought last
 * season's products with it. A shopper with nothing viewed inside the window
 * gets no row, the same as a first-time visitor.
 *
 * WHY RANKED, NOT SHUFFLED. The row used to be shuffled once per visit, so
 * only about one card in five came from the product the shopper had just
 * looked at, and nothing on the page could say why a card was there. The order
 * is now decided by the views themselves and each card names the view behind
 * it. The row still changes as the shopper browses - a new view is a new first
 * source - but never at random.
 *
 * The same file is loaded by `node --test`. The pure functions are exported for
 * that; the browser half only runs where there is a document.
 */
(function (root) {
  'use strict';

  var PER_SOURCE = 4;
  var SOURCES = 5;
  var MAX_AGE_DAYS = 30;
  var DAY_MS = 24 * 60 * 60 * 1000;

  // ---------------------------------------------------------------------------
  // Pure functions - tested in frontend/storefront/tests/ymal-inspired.test.js
  // ---------------------------------------------------------------------------

  // The handles the row is built from: the newest `limit` entries viewed within
  // `maxAgeDays` of `now`, skipping the product on this page. `viewed` is the
  // recorder's list, newest first, each entry { handle, ts }.
  //
  // An entry with no usable time is treated as too old. The recorder has
  // written `ts` since its first version, so this only meets damaged storage,
  // and a view that cannot be shown to be recent must not drive the row.
  function recentSources(viewed, options) {
    var cutoff = options.now - options.maxAgeDays * DAY_MS;
    var out = [];
    (viewed || []).forEach(function (entry) {
      if (out.length >= options.limit) return;
      if (!entry || !entry.handle || entry.handle === options.current) return;
      if (typeof entry.ts !== 'number' || !isFinite(entry.ts)) return;
      if (entry.ts < cutoff) return;
      if (out.indexOf(entry.handle) !== -1) return;
      out.push(entry.handle);
    });
    return out;
  }

  // What the row shows, in order: [{ handle, source }], where `source` is the
  // index of the most recent view that recommended it - the one the card's
  // "Because you viewed" line names.
  //
  // `sources` runs newest view first; each is that product's Featured handles,
  // best first, or null/empty when it had nothing eligible or its fetch failed.
  //
  //   1. Excluded products are dropped from each source BEFORE counting, so a
  //      source whose best pick the shopper has already seen still leads with
  //      its next one rather than falling behind every other source.
  //   2. Products are grouped by STYLE. A style's colorways are separate
  //      products with separate handles, and two viewed products often
  //      recommend different colorways of the same sweater. Counted per handle
  //      that is two weak recommendations and two cards of one jersey; counted
  //      per style it is one strong recommendation and one card. The colorway
  //      shown is the one the most recent view recommended. A handle with no
  //      known style counts as a style of its own.
  //   3. Order: styles recommended by more views first. Then by how high the
  //      style sat in a source's list, then by how recent that view was - which
  //      is a round robin: the latest view's best pick, the view before's best
  //      pick, ..., then everyone's second pick. Handle last, so the order is
  //      total and the same in every browser.
  function plan(options) {
    var excluded = options.excluded || new Set();
    var styles = options.styles || {};
    var byStyle = Object.create(null);
    var entries = [];

    (options.sources || []).forEach(function (source, sourceIndex) {
      if (!source || !source.length) return;
      var counted = Object.create(null);
      source
        .filter(function (handle) { return handle && !excluded.has(handle); })
        .slice(0, options.perSource)
        .forEach(function (handle, pick) {
          var key = styles[handle] || handle;
          // One vote per view, however many colorways of the style it lists.
          if (counted[key]) return;
          counted[key] = true;

          var entry = byStyle[key];
          if (!entry) {
            entry = byStyle[key] = {
              handle: handle, source: sourceIndex, votes: 0, pick: pick
            };
            entries.push(entry);
          }
          entry.votes += 1;
          if (pick < entry.pick) entry.pick = pick;
        });
    });

    return entries
      .sort(function (a, b) {
        if (a.votes !== b.votes) return b.votes - a.votes;
        if (a.pick !== b.pick) return a.pick - b.pick;
        if (a.source !== b.source) return a.source - b.source;
        return a.handle < b.handle ? -1 : a.handle > b.handle ? 1 : 0;
      })
      .map(function (entry) {
        return { handle: entry.handle, source: entry.source };
      });
  }

  // The line under a card. Empty when there is no label (the section setting
  // was cleared, or an older section file is installed) or no title (an older
  // ymal-ibyv template), and then no line is drawn at all. The *SALE* marker
  // is a merchandising flag in the title, not part of the product's name.
  function reasonText(label, title) {
    var prefix = String(label || '').trim();
    var name = String(title || '').replace(/\*SALE\*/gi, ' ').replace(/\s+/g, ' ').trim();
    return prefix && name ? prefix + ' ' + name : '';
  }

  var api = {
    recentSources: recentSources,
    plan: plan,
    reasonText: reasonText,
    PER_SOURCE: PER_SOURCE,
    SOURCES: SOURCES,
    MAX_AGE_DAYS: MAX_AGE_DAYS
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }

  if (typeof document === 'undefined') return;

  // ---------------------------------------------------------------------------
  // Browser
  // ---------------------------------------------------------------------------

  // Run once per page, however many times the script tag appears.
  if (root.__ymalInspired) return;
  root.__ymalInspired = true;

  var VIEWED_KEY = 'ymal:viewed';
  var BLOCK = 'inspired_by_views';

  function readViewed() {
    try {
      var list = JSON.parse(root.localStorage.getItem(VIEWED_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) {
      // Private browsing throws rather than returning null. No history means
      // no row, which is the correct outcome.
      return [];
    }
  }

  function getText(url) {
    return fetch(url, { credentials: 'same-origin' })
      .then(function (res) { return res.ok ? res.text() : ''; })
      .catch(function () { return ''; });
  }

  // { handles, styles, title } - styles[i] is the style of handles[i], and
  // title is the viewed product's own, for the "Because you viewed" line. An
  // older template has no `styles` (every product then counts as its own
  // style) or no `title` (its cards then carry no line).
  function sourceFor(handle) {
    return getText('/products/' + encodeURIComponent(handle) + '?view=ymal-ibyv')
      .then(function (text) {
        try {
          var data = JSON.parse(text);
          return {
            handles: Array.isArray(data.handles) ? data.handles : [],
            styles: Array.isArray(data.styles) ? data.styles : [],
            title: typeof data.title === 'string' ? data.title : ''
          };
        } catch (e) {
          // Deleted, unpublished or renamed product - no source, not an error.
          return { handles: [], styles: [], title: '' };
        }
      });
  }

  function cartHandles() {
    return fetch('/cart.js', { credentials: 'same-origin' })
      .then(function (res) { return res.ok ? res.json() : { items: [] }; })
      .then(function (cart) {
        return (cart.items || []).map(function (item) { return item.handle; });
      })
      .catch(function () { return []; });
  }

  function cardFor(handle) {
    return getText('/products/' + encodeURIComponent(handle) + '?view=ymal-block')
      .then(function (html) { return html.trim(); });
  }

  function track(name, detail) {
    if (typeof root.ymalTrack === 'function') root.ymalTrack(name, detail);
  }

  // Every product taken from YMAL for this cart - see ymal-track.js
  // ymalClicked. Just this one when tracking is not loaded.
  function clicked(handle) {
    return typeof root.ymalClicked === 'function' ? root.ymalClicked(handle) : handle;
  }

  // Fetch cards in planned order until the row is full. In batches rather than
  // all at once: most candidates survive, so twice the slots is usually one
  // round, and a stock change that blanks a card just pulls from the next batch.
  function fillCards(ordered, slots) {
    var shown = [];
    var cursor = 0;

    function nextBatch() {
      if (shown.length >= slots || cursor >= ordered.length) {
        return Promise.resolve(shown);
      }
      var batch = ordered.slice(cursor, cursor + slots * 2);
      cursor += batch.length;
      return Promise.all(batch.map(function (item) { return cardFor(item.handle); }))
        .then(function (cards) {
          cards.forEach(function (html, i) {
            if (html && shown.length < slots) {
              shown.push({ handle: batch[i].handle, reason: batch[i].reason, html: html });
            }
          });
          return nextBatch();
        });
    }

    return nextBatch();
  }

  // "Because you viewed <title>", inside the card so it travels with it in the
  // carousel. Put with the theme's own product text when that can be found, so
  // it takes the same alignment; at the end of the card otherwise. Set as text,
  // never as HTML - a product title is not markup.
  function addReason(node, text) {
    if (!text) return;
    var line = document.createElement('p');
    line.className = 'ymal-ibyv__reason';
    line.setAttribute('data-ymal-reason', '');
    line.textContent = text;
    (node.querySelector('.product-info') || node).appendChild(line);
  }

  function render(section, cards) {
    var grid = section.querySelector('[data-ymal-items]');
    if (!grid) return [];
    // The theme's carousel only moves children marked as slides.
    var carousel = section.querySelector('carousel-slider');

    cards.forEach(function (card, index) {
      var holder = document.createElement('template');
      holder.innerHTML = card.html;
      var node = holder.content.firstElementChild;
      if (!node) return;
      node.setAttribute('data-ymal-handle', card.handle);
      node.setAttribute('data-ymal-position', String(index + 1));
      addReason(node, card.reason);
      if (carousel) {
        var slide = document.createElement('div');
        slide.className = 'slider__item';
        slide.appendChild(node);
        grid.appendChild(slide);
      } else {
        grid.appendChild(node);
      }
    });

    return cards.map(function (card) { return card.handle; });
  }

  // The theme's <carousel-slider> set itself up while the page parsed, when
  // this row had no slides, and switched itself off. refresh() is its own
  // re-initialise hook. It measures card widths, so the row must already be
  // visible when this runs.
  function refreshCarousel(section) {
    var carousel = section.querySelector('carousel-slider');
    if (!carousel || typeof carousel.refresh !== 'function') return;
    try {
      carousel.refresh();
    } catch (e) {
      /* without the carousel the cards still show, just not as a slider */
    }
  }

  function wireTracking(section, handles, pageType, anchor) {
    if ('IntersectionObserver' in root) {
      var seen = false;
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting || seen) return;
          seen = true;
          io.disconnect();
          // Counted when half the row is on screen - an impression nobody saw
          // would flatter every click rate built on it.
          track('ymal_impression', {
            block: BLOCK, page_type: pageType, anchor: anchor, handles: handles
          });
        });
      }, { threshold: 0.5 });
      io.observe(section);
    }

    section.addEventListener('click', function (event) {
      var card = event.target.closest('[data-ymal-handle]');
      if (!card || !section.contains(card)) return;
      // The "Because you viewed" line sits inside the card but leads nowhere.
      // A tap on it is not a click on the product, and counting it would also
      // credit this block with whatever the shopper buys next.
      if (event.target.closest('[data-ymal-reason]')) return;

      track('ymal_click', {
        block: BLOCK,
        page_type: pageType,
        anchor: anchor,
        handle: card.getAttribute('data-ymal-handle'),
        position: Number(card.getAttribute('data-ymal-position'))
      });

      // The cart attributes that attribute a later purchase to this block -
      // the same ones every other YMAL row writes. ymal-track.js remembers the
      // click itself, so add to cart is recorded without anything here. The
      // handle is what lets the order pass tell "this order involved YMAL"
      // from "YMAL sold this".
      try {
        fetch('/cart/update.js', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            attributes: {
              'YMAL block': BLOCK,
              'YMAL product': card.getAttribute('data-ymal-handle'),
              'YMAL products': clicked(card.getAttribute('data-ymal-handle'))
            }
          })
        }).catch(function () {});
      } catch (e) {
        /* attribution is never worth breaking a storefront over */
      }
    });
  }

  function build(section) {
    var current = section.getAttribute('data-ymal-current') || '';
    var pageType = section.getAttribute('data-ymal-page') || 'unknown';
    var slots = parseInt(section.getAttribute('data-ymal-slots'), 10) || 4;
    // Both are section settings. An older section file sends neither: the
    // window then falls back to the default and the cards carry no line.
    var maxAgeDays = parseInt(section.getAttribute('data-ymal-max-age-days'), 10);
    if (!(maxAgeDays > 0)) maxAgeDays = MAX_AGE_DAYS;
    var reasonLabel = section.getAttribute('data-ymal-reason-label') || '';

    var history = readViewed();
    var viewed = history.map(function (item) { return item && item.handle; })
      .filter(Boolean);

    var sourceHandles = recentSources(history, {
      current: current,
      now: Date.now(),
      maxAgeDays: maxAgeDays,
      limit: SOURCES
    });

    // Nothing viewed lately beyond this page: nothing to be inspired by. Stay
    // hidden.
    if (!sourceHandles.length) return;

    Promise.all([
      Promise.all(sourceHandles.map(sourceFor)),
      cartHandles()
    ]).then(function (results) {
      var sources = results[0];
      var styles = {};
      sources.forEach(function (source) {
        source.handles.forEach(function (handle, i) {
          if (source.styles[i]) styles[handle] = source.styles[i];
        });
      });

      // Everything in the history is excluded, however long ago it was viewed:
      // the window decides what the row is built FROM, not what the shopper
      // has already seen.
      var excluded = new Set(viewed.concat(results[1], [current]));
      var ordered = plan({
        sources: sources.map(function (source) { return source.handles; }),
        perSource: PER_SOURCE,
        excluded: excluded,
        styles: styles
      }).map(function (item) {
        return {
          handle: item.handle,
          reason: reasonText(reasonLabel, sources[item.source].title)
        };
      });
      if (!ordered.length) return null;
      return fillCards(ordered, slots);
    }).then(function (cards) {
      if (!cards || !cards.length) return;
      var handles = render(section, cards);
      // Never a heading with nothing under it.
      if (!handles.length) return;
      section.hidden = false;
      refreshCarousel(section);
      wireTracking(section, handles, pageType, current);
    }).catch(function () {
      /* a recommendation row is never worth breaking a product page over */
    });
  }

  function start(section) {
    if (section.getAttribute('data-ymal-ready')) return;
    section.setAttribute('data-ymal-ready', '1');

    // Do nothing until the shopper scrolls near it. Up to five source fetches
    // and a handful of cards should not compete with the product page loading.
    //
    // Watch the section's wrapper, never the row itself: the row is `hidden`
    // until it has cards, and a display:none element never intersects
    // anything - observing it directly meant the row waited forever.
    var watched = section.parentElement;
    if (!('IntersectionObserver' in root) || !watched) {
      build(section);
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        io.disconnect();
        build(section);
      });
    }, { rootMargin: '0px 0px 600px 0px' });
    io.observe(watched);
  }

  function init() {
    document.querySelectorAll('[data-ymal-ibyv]').forEach(start);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : this);

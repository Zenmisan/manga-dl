var _MP = 'https://mangapill.com';

async function _fetchDoc(url) {
  var data = await apiFetch('/manga/proxy/html?url=' + encodeURIComponent(url));
  return new DOMParser().parseFromString(data.html, 'text/html');
}

function _humanizeSlug(id) {
  var slug = id.replace(/^\d+\//, '').replace(/[-_]+/g, ' ').trim();
  return slug ? slug.replace(/\b\w/g, function(c) { return c.toUpperCase(); }) : id;
}

function _parseCards(doc) {
  var byId = {};
  var order = [];
  doc.querySelectorAll('.grid a[href*="/manga/"]').forEach(function(a) {
    var href = a.getAttribute('href') || '';
    if (href.includes('/chapters/')) return;
    var id = href.split('/manga/')[1]?.replace(/\/$/, '') || '';
    if (!id) return;

    var card = a.parentElement || a;
    var img = a.querySelector('img') || card.querySelector('img');
    var cover = img ? (img.getAttribute('data-src') || img.getAttribute('src')) : null;
    if (cover && !cover.startsWith('http')) cover = _MP + cover;

    var titleEl = a.querySelector('.font-black, .font-bold, .text-sm, p, .line-clamp-2') ||
      card.querySelector('a[href*="/manga/"] .font-black, a[href*="/manga/"] .font-bold, a[href*="/manga/"] .line-clamp-2');
    var rawTitle = titleEl ? titleEl.textContent.trim() : (!a.querySelector('img') ? a.textContent.trim() : '');

    if (!byId[id]) {
      byId[id] = {
        id: id,
        title: rawTitle || _humanizeSlug(id),
        cover_url: cover || null,
        provider: 'mangapill',
        url: _MP + href,
        status: null,
        _hasExplicitTitle: Boolean(rawTitle),
      };
      order.push(id);
    } else {
      if (cover && !byId[id].cover_url) byId[id].cover_url = cover;
      if (rawTitle && !byId[id]._hasExplicitTitle) {
        byId[id].title = rawTitle;
        byId[id]._hasExplicitTitle = true;
      }
    }
  });
  return order.map(function(id) {
    var item = byId[id];
    delete item._hasExplicitTitle;
    return item;
  });
}

var extension = {
  async search(query, page) {
    var p = page || 1;
    var url = _MP + '/search?q=' + encodeURIComponent(query) + '&page=' + p;
    var doc = await _fetchDoc(url);
    return _parseCards(doc);
  },

  async getMangaDetail(mangaId) {
    var doc = await _fetchDoc(_MP + '/manga/' + mangaId);
    var title = (doc.querySelector('h1, .font-bold') || {}).textContent || mangaId;
    var cover = doc.querySelector('.flex img, [class*="cover"] img');
    var desc = doc.querySelector('[class*="description"], .prose');
    var chapters = [];
    doc.querySelectorAll('#chapters a[href*="/chapters/"]').forEach(function(a) {
      var href = a.getAttribute('href') || '';
      var chId = href.split('/chapters/')[1]?.replace(/\/$/, '') || '';
      var text = a.textContent.trim();
      var numM = text.match(/([\d.]+)/);
      chapters.push({
        id: chId,
        title: text,
        number: numM ? parseFloat(numM[1]) : 0,
        published_at: null,
      });
    });
    return {
      id: mangaId,
      title: title.trim(),
      cover_url: cover ? (cover.getAttribute('data-src') || cover.getAttribute('src')) : null,
      description: desc ? desc.textContent.trim() : null,
      status: null, genres: [], authors: [],
      provider: 'mangapill',
      url: _MP + '/manga/' + mangaId,
      chapters: chapters,
    };
  },

  async getPages(chapterId) {
    var doc = await _fetchDoc(_MP + '/chapters/' + chapterId);
    var pages = [];
    doc.querySelectorAll('chapter-page img[data-src], .reading-content img').forEach(function(img) {
      var src = img.getAttribute('data-src') || img.getAttribute('src');
      if (src && src.startsWith('http')) pages.push(src);
    });
    return pages;
  },

  async getPopular(page) {
    var p = page || 1;
    // /search with no query is JS-rendered and returns nothing; homepage is SSR
    var url = p === 1 ? _MP + '/' : _MP + '/search?status=&type=&page=' + p;
    var doc = await _fetchDoc(url);
    return _parseCards(doc);
  },

  async getLatest(page) {
    var p = page || 1;
    var doc = await _fetchDoc(_MP + '/chapters?page=' + p);
    // Latest page lists recent chapters — extract unique manga
    var results = [];
    var seen = {};
    doc.querySelectorAll('a[href*="/manga/"]').forEach(function(a) {
      var href = a.getAttribute('href') || '';
      var id = href.split('/manga/')[1]?.replace(/\/$/, '') || '';
      if (!id || seen[id] || href.includes('/chapters/')) return;
      seen[id] = true;
      results.push({ id: id, title: a.textContent.trim(), cover_url: null, provider: 'mangapill', url: _MP + href, status: null });
    });
    return results;
  },
};

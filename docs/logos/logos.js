(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const items = [
    ['Gallery Serif', '端正なセリフ体と余白で、静かなギャラリーの表情に。'],
    ['Light Sans', '細い線と広い字間で、軽やかに名前を伝える。'],
    ['Stacked Serif', '二段に重ねた文字と長い斜線が、縦のリズムをつくる。'],
    ['Geometric', '幾何学的な文字の輪郭を、すっきりと揃える。'],
    ['Lowercase', '小文字のやわらかい表情で、名前との距離を近づける。'],
    ['Serif Monogram', 'FとTを斜線で結び、端正なモノグラムに。'],
    ['Shared Stem', 'FとTの線をつなぎ、ひとつの記号にまとめる。'],
    ['Circle Slash', '円と斜線だけで、形と音の境目を描く。'],
    ['Three Shapes', '三角、円、四角を並べ、図形の実験をそのまま印に。'],
    ['Half Circles', '塗りと輪郭の半円で、二つの異なる表情を対にする。'],
    ['Sine Wave', '一本の波に、音のゆるやかな起伏を託す。'],
    ['Tuning Fork', '音叉を思わせる線で、音を確かめる道具の姿に。'],
    ['Resonance', '重なる円弧で、響きが広がる様子を描く。'],
    ['Ratio', '長さと区切りを並べ、数の比率を思わせる印に。'],
    ['Two Os', '二つのOの塗りを変えて、名前の中に小さな対比を置く。'],
    ['Square Ligature', '太いFとTを組み合わせ、確かな輪郭の一体形に。'],
    ['Italic', '傾いたセリフ体で、静けさの中に動きを添える。'],
    ['Catalogue', '枠と罫線で文字を整え、展示図録のような佇まいに。'],
    ['Phase', '円、線、点の位置関係で、音の位相を思わせる。'],
    ['Reverse', '黒い面に白い文字を置き、輪郭を鮮明に見せる。']
  ].map(([title, description], index) => ({title, description, index, number: String(index + 1).padStart(2, '0')}));
  const storageKey = 'formtone-logo-favorites-v1';
  const imagePath = './formtone-logo-board.png';
  const dialog = $('#logo-dialog');
  let favorites = [];
  let activeIndex = 0;
  let returnFocus = null;
  let toastTimer;
  let imageRequest = 0;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(saved)) favorites = [...new Set(saved)].filter(value => Number.isInteger(value) && value >= 0 && value < items.length).slice(0, 3);
  } catch (_) { /* Browsing without local storage remains fully functional. */ }

  function position(index) {
    return {x: (index % 4) * (100 / 3), y: Math.floor(index / 4) * 25};
  }
  function setImage(element, item) {
    const {x, y} = position(item.index);
    element.style.setProperty('--logo-x', `${x}%`);
    element.style.setProperty('--logo-y', `${y}%`);
    element.setAttribute('aria-label', `ロゴ案${item.number} ${item.title}`);
  }
  function announce(message) {
    const toast = $('#toast');
    clearTimeout(toastTimer);
    if (dialog.open) {
      $('#dialog-feedback').textContent = message;
      toast.classList.remove('visible');
    } else {
      toast.textContent = message;
      toast.classList.add('visible');
    }
    toastTimer = setTimeout(() => {
      toast.classList.remove('visible');
      $('#dialog-feedback').textContent = '';
    }, 2600);
  }
  function persistFavorites() {
    try { localStorage.setItem(storageKey, JSON.stringify(favorites)); } catch (_) { /* Optional persistence. */ }
  }
  function updateFavorites() {
    const set = new Set(favorites);
    $$('[data-favorite]').forEach(button => {
      const item = items[Number(button.dataset.favorite)];
      const selected = set.has(item.index);
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-label', `${item.number} ${item.title}をお気に入り${selected ? 'から外す' : 'に入れる'}`);
      button.querySelector('span').textContent = selected ? '★' : '☆';
      button.closest('.logo-card').classList.toggle('is-favorite', selected);
    });
    $('#favorites-count').textContent = `${favorites.length} / 3`;
    $('#clear-favorites').hidden = favorites.length === 0;
    $('#favorites-list').innerHTML = favorites.length ? favorites.map(index => {
      const item = items[index];
      return `<button class="favorite-chip" type="button" data-open-favorite="${index}" aria-label="お気に入り${item.number} ${item.title}を拡大"><span class="chip-number">${item.number}</span><span class="chip-title">${item.title}</span></button>`;
    }).join('') : '<span class="favorites-empty">まだ選んでいません</span>';
    $$('[data-open-favorite]').forEach(button => button.addEventListener('click', () => openLogo(Number(button.dataset.openFavorite), button)));
    updateDialogFavorite();
  }
  function updateDialogFavorite() {
    const selected = favorites.includes(activeIndex);
    $('#dialog-favorite').setAttribute('aria-pressed', String(selected));
    $('#dialog-favorite .star-icon').textContent = selected ? '★' : '☆';
    $('#dialog-favorite-label').textContent = selected ? 'お気に入りから外す' : 'お気に入りに入れる';
  }
  function toggleFavorite(index) {
    const wasSelected = favorites.includes(index);
    if (wasSelected) favorites = favorites.filter(value => value !== index);
    else {
      if (favorites.length >= 3) {
        announce('お気に入りは3案までです。1案外すと追加できます。');
        return;
      }
      favorites.push(index);
    }
    persistFavorites();
    updateFavorites();
    announce(`${items[index].number}をお気に入り${wasSelected ? 'から外しました' : 'に入れました'}。`);
  }
  function renderDialog() {
    const item = items[activeIndex];
    $('#dialog-feedback').textContent = '';
    $('#dialog-counter').textContent = `${item.number} / 20`;
    $('#dialog-label').textContent = `LOGO STUDY ${item.number}`;
    $('#dialog-title').textContent = item.title;
    $('#dialog-description').textContent = item.description;
    setImage($('#dialog-image'), item);
    setImage($('#mini-image'), item);
    updateDialogFavorite();
  }
  function openLogo(index, trigger) {
    activeIndex = index;
    if (!dialog.open) returnFocus = trigger || document.activeElement;
    renderDialog();
    if (!dialog.open) {
      dialog.showModal();
      document.body.classList.add('dialog-open');
      $('#close-dialog').focus({preventScroll:true});
    }
    dialog.scrollTop = 0;
  }
  function navigate(offset) {
    activeIndex = (activeIndex + offset + items.length) % items.length;
    renderDialog();
    dialog.scrollTop = 0;
  }

  $('#logo-grid').innerHTML = items.map(item => {
    const {x, y} = position(item.index);
    return `<article class="logo-card${item.index === 8 ? ' is-adopted' : ''}"><button class="logo-open" type="button" data-open="${item.index}" aria-label="ロゴ案${item.number} ${item.title}を拡大"><div class="logo-image" role="img" aria-label="ロゴ案${item.number} ${item.title}" style="--logo-x:${x}%;--logo-y:${y}%"><div class="image-placeholder" aria-hidden="true"><span>FORM / TONE</span><small>STUDY ${item.number}</small></div></div><div class="card-caption"><span class="card-number">${item.number}</span><span class="card-title">${item.title}${item.index === 8 ? ' <small>採用</small>' : ''}</span></div><p class="card-description">${item.description}</p></button><button class="favorite-button" type="button" data-favorite="${item.index}" aria-pressed="false" aria-label="${item.number}をお気に入りに入れる"><span aria-hidden="true">☆</span></button></article>`;
  }).join('');
  $$('[data-open]').forEach(button => button.addEventListener('click', () => openLogo(Number(button.dataset.open), button)));
  $$('[data-favorite]').forEach(button => button.addEventListener('click', () => toggleFavorite(Number(button.dataset.favorite))));
  $('#dialog-favorite').addEventListener('click', () => toggleFavorite(activeIndex));
  $('#clear-favorites').addEventListener('click', () => {
    favorites = [];
    persistFavorites();
    updateFavorites();
    announce('お気に入りをすべて外しました。');
  });
  $('#previous-logo').addEventListener('click', () => navigate(-1));
  $('#next-logo').addEventListener('click', () => navigate(1));
  $('#close-dialog').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      navigate(event.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  dialog.addEventListener('close', () => {
    document.body.classList.remove('dialog-open');
    if (returnFocus?.isConnected) returnFocus.focus({preventScroll:true});
    else $(`[data-open="${activeIndex}"]`)?.focus({preventScroll:true});
    returnFocus = null;
  });

  function loadBoard(retry = false) {
    const request = ++imageRequest;
    const source = retry ? `${imagePath}?reload=${Date.now()}` : imagePath;
    const image = new Image();
    $('#asset-message').hidden = false;
    $('#asset-message-text').textContent = 'ロゴ画像を読み込んでいます。';
    $('#retry-image').hidden = true;
    image.onload = () => {
      if (request !== imageRequest) return;
      document.documentElement.style.setProperty('--logo-board', `url("${source}")`);
      document.documentElement.classList.add('images-ready');
      $('#asset-message').hidden = true;
    };
    image.onerror = () => {
      if (request !== imageRequest) return;
      $('#asset-message-text').textContent = '画像を読み込めませんでした。もう一度お試しください。';
      $('#retry-image').hidden = false;
    };
    image.src = source;
  }
  $('#retry-image').addEventListener('click', () => loadBoard(true));
  updateFavorites();
  loadBoard();
})();

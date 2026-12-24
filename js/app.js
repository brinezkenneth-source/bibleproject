// Selah Charades — Game Engine & UI Controller
(() => {
  const TEAM_COLORS = [
    '#1E3A5F', '#C84E36', '#2B6F4E', '#D99B26',
    '#6D3D63', '#216869', '#A85B32', '#3F6299',
    '#8E3B46', '#567A3E', '#B36B19', '#4B5E6B'
  ];
  const MAX_TEAMS = 16;
  const TIMER_CIRCUMFERENCE = 2 * Math.PI * 20;

  const state = {
    lang: localStorage.getItem('bc_lang') || (navigator.language?.startsWith('es') ? 'es' : 'en'),
    homeDiff: 'all',
    selectedDeckId: 'nativity',
    mode: 'team', // 'team' | 'forehead' | 'solo'
    timerSeconds: 60,
    setupDiff: 'all',
    twistMode: 'classic', // 'classic' | 'mix'
    roundsPerTeam: 2,
    teams: [
      { id: 1, name: '', color: TEAM_COLORS[0], score: 0 },
      { id: 2, name: '', color: TEAM_COLORS[1], score: 0 }
    ],
    customCards: loadCustomCards(),

    // Match runtime state
    currentTurnIndex: 0, // 0 .. (teams.length * roundsPerTeam - 1)
    totalTurns: 4,
    usedCardKeys: new Set(),
    roundQueue: [],
    currentCard: null,
    currentTwist: null,
    roundLog: [], // [{ card, status: 'correct' | 'pass', twist }]
    timeLeft: 60,
    timerId: null,
    countdownId: null,
    paused: false,
    cardHidden: false,
    hintOpen: false,
    scoringLock: false,
    totalCardsPlayed: 0,
    currentStreak: 0,
    bestStreak: 0,

    // Forehead motion sensors
    motionEnabled: false,
    tiltNeutralArmed: true
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  // ---------- Storage Helpers ----------
  function loadCustomCards() {
    try {
      const raw = localStorage.getItem('bc_custom_cards');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveCustomCards() {
    localStorage.setItem('bc_custom_cards', JSON.stringify(state.customCards));
  }

  function t(key, vars = {}) {
    const dict = I18N[state.lang] || I18N.en;
    let str = dict[key] || I18N.en[key] || key;
    Object.entries(vars).forEach(([k, v]) => {
      str = str.replaceAll(`{${k}}`, v);
    });
    return str;
  }

  function cardWord(card) {
    return state.lang === 'es' ? (card.es || card.en) : (card.en || card.es);
  }

  function cardHint(card) {
    return state.lang === 'es' ? (card.hintEs || card.hintEn || '') : (card.hintEn || card.hintEs || '');
  }

  function cardRef(card) {
    return state.lang === 'es' ? (card.refEs || card.refEn || '') : (card.refEn || card.refEs || '');
  }

  function cardKey(card) {
    return `${card.en}|${card.es}`.toLowerCase();
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  // ---------- Deck Helpers ----------
  function getCustomDeckObject() {
    return {
      id: 'custom',
      color: '#6D3D63',
      accent: '#E2A738',
      surface: '#FAF4F8',
      isCustom: true,
      titleEn: 'My Family Deck',
      titleEs: 'Mi Mazo Familiar',
      descEn: 'Your own family jokes, stories & favorites',
      descEs: 'Tus propias cartas, bromas e historias favoritas',
      cards: state.customCards.map((c) => ({
        en: c.word,
        es: c.word,
        hintEn: c.hint || '',
        hintEs: c.hint || '',
        refEn: c.ref || '',
        refEs: c.ref || '',
        diff: 'easy'
      }))
    };
  }

  function getMixDeckObject() {
    const all = BIBLE_DECKS.flatMap((d) => d.cards);
    return {
      id: 'mix',
      color: '#1E3A5F',
      accent: '#D99B26',
      image: 'assets/deck-miracles.jpg',
      titleEn: 'All Decks Shuffled',
      titleEs: 'Todos los Mazos',
      descEn: 'Every Bible story, hero, animal, object & Nativity card mixed together',
      descEs: 'Todas las historias, héroes, animales, objetos y Navidad mezclados',
      cards: all
    };
  }

  function getDeckById(id) {
    if (id === 'custom') return getCustomDeckObject();
    if (id === 'mix') return getMixDeckObject();
    return BIBLE_DECKS.find((d) => d.id === id) || BIBLE_DECKS[0];
  }

  function filterCards(cards, diff) {
    if (diff === 'all') return cards.slice();
    return cards.filter((c) => c.diff === diff);
  }

  function deckTitle(deck) {
    return state.lang === 'es' ? deck.titleEs : deck.titleEn;
  }

  function deckDesc(deck) {
    return state.lang === 'es' ? deck.descEs : deck.descEn;
  }

  function diffLabel(diff) {
    if (diff === 'easy') return t('difficultyEasy');
    if (diff === 'medium') return t('difficultyMedium');
    if (diff === 'hard') return t('difficultyHard');
    return t('difficultyAll');
  }

  // ---------- View Navigation ----------
  function showView(id) {
    $$('.view').forEach((v) => v.classList.toggle('is-active', v.id === id));
    const isFullscreen = id === 'view-ready' || id === 'view-countdown' || id === 'view-play';
    $('#app-header').classList.toggle('is-hidden', isFullscreen);
    document.body.classList.toggle('is-playing', isFullscreen);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.hidden = false;
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  }

  // ---------- Localization Render ----------
  function applyI18n() {
    document.documentElement.lang = state.lang;
    $$('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      el.textContent = t(key);
    });
    $$('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      el.setAttribute('placeholder', t(key));
    });
    $$('.lang-opt').forEach((opt) => {
      opt.classList.toggle('is-active', opt.dataset.lang === state.lang);
    });
    const nativity = BIBLE_DECKS[0];
    $('#hero-spotlight-deck').textContent = `${deckTitle(nativity)} →`;
    updateSoundIcon();
    renderDeckGrid();
    renderSetupDeckBanner();
    renderTeamsEditor();
    renderCustomModalList();
    updateTwistDesc();
  }

  function updateSoundIcon() {
    const muted = GameAudio.isMuted();
    $('#icon-sound-on').hidden = muted;
    $('#icon-sound-off').hidden = !muted;
    $('#sound-toggle-btn').setAttribute('title', muted ? t('soundOff') : t('soundOn'));
  }

  // ---------- Home View ----------
  function renderDeckGrid() {
    const grid = $('#deck-grid');
    const allDecks = [...BIBLE_DECKS, getCustomDeckObject()];
    grid.innerHTML = allDecks.map((deck) => {
      const filtered = filterCards(deck.cards, state.homeDiff);
      const count = deck.isCustom ? deck.cards.length : filtered.length;
      const badge = state.lang === 'es' ? deck.badgeEs : deck.badgeEn;
      const coverHtml = deck.isCustom
        ? `<div class="deck-cover deck-cover-custom">
            <svg viewBox="0 0 64 64" width="60" height="60" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="14" y="10" width="30" height="42" rx="6" transform="rotate(-6 29 31)" fill="rgba(255,253,249,0.14)"/>
              <rect x="20" y="12" width="30" height="42" rx="6" fill="rgba(255,253,249,0.2)"/>
              <path d="M35 25v16M27 33h16" stroke="#F6CA6B" stroke-width="3.2"/>
            </svg>
           </div>`
        : `<div class="deck-cover" style="--deck-color:${deck.color}">
            <img src="${deck.image}" alt="${escapeHtml(deckTitle(deck))}" loading="lazy" />
            ${badge ? `<span class="deck-ribbon">${escapeHtml(badge)}</span>` : ''}
           </div>`;

      const countText = deck.isCustom && count === 0
        ? t('customEmptyHint')
        : t('cardsCount', { n: count });

      return `
        <button type="button" class="deck-card" data-deck-id="${deck.id}">
          ${coverHtml}
          <div class="deck-body">
            <h3>${escapeHtml(deckTitle(deck))}</h3>
            <p>${escapeHtml(deckDesc(deck))}</p>
            <div class="deck-footer">
              <span>${escapeHtml(countText)}</span>
              <span class="deck-play-arrow" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="9 18 15 12 9 6"></polyline>
                </svg>
              </span>
            </div>
          </div>
        </button>
      `;
    }).join('');

    $$('.deck-card', grid).forEach((btn) => {
      btn.addEventListener('click', () => {
        GameAudio.unlock();
        GameAudio.tap();
        const id = btn.dataset.deckId;
        if (id === 'custom' && state.customCards.length === 0) {
          openModal('modal-custom');
          return;
        }
        state.selectedDeckId = id;
        state.setupDiff = id === 'custom' || id === 'kids' ? 'all' : state.homeDiff;
        openSetup();
      });
    });
  }

  // ---------- Setup View ----------
  function openSetup() {
    renderSetupDeckBanner();
    syncSetupControls();
    renderTeamsEditor();
    $('#setup-alert').hidden = true;
    showView('view-setup');
  }

  function renderSetupDeckBanner() {
    const deck = getDeckById(state.selectedDeckId);
    const thumb = $('#setup-deck-thumb');
    if (deck.isCustom) {
      thumb.style.background = 'linear-gradient(135deg, #6D3D63 0%, #4B2B4C 100%)';
      thumb.innerHTML = `<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="#F6CA6B" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`;
    } else {
      thumb.style.background = deck.color;
      thumb.innerHTML = `<img src="${deck.image}" alt="${escapeHtml(deckTitle(deck))}" />`;
    }
    $('#setup-deck-title').textContent = deckTitle(deck);
    $('#setup-deck-desc').textContent = deckDesc(deck);
    const available = filterCards(deck.cards, state.setupDiff).length;
    $('#setup-deck-count').textContent = t('cardsCount', { n: available });
  }

  function syncSetupControls() {
    $$('#mode-selector .choice-card').forEach((c) => {
      c.classList.toggle('is-active', c.dataset.mode === state.mode);
    });
    $$('#timer-selector .seg-btn').forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset.time) === state.timerSeconds);
    });
    $$('#setup-diff-selector .seg-btn').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.diff === state.setupDiff);
    });
    $$('#twist-selector .seg-btn').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.twist === state.twistMode);
    });
    $$('#rounds-selector .seg-btn').forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset.rounds) === state.roundsPerTeam);
    });

    const isTeam = state.mode === 'team' || state.mode === 'forehead';
    $('#teams-panel').hidden = !isTeam;
    $('#rounds-per-team-group').hidden = !isTeam;

    const needsMotion = state.mode === 'forehead' && typeof DeviceOrientationEvent !== 'undefined';
    $('#motion-permission-row').hidden = !needsMotion;
    updateTwistDesc();
  }

  function updateTwistDesc() {
    $('#twist-desc').textContent = state.twistMode === 'mix' ? t('twistMixDesc') : t('twistClassicDesc');
  }

  function getTeamDisplayName(team, idx) {
    return team.name.trim() || t('teamDefault', { n: idx + 1 });
  }

  function renderTeamsEditor() {
    const list = $('#teams-list');
    list.innerHTML = state.teams.map((team, idx) => `
      <div class="team-row">
        <span class="team-dot" style="background:${team.color}"></span>
        <input
          type="text"
          maxlength="22"
          data-team-idx="${idx}"
          value="${escapeHtml(team.name)}"
          placeholder="${escapeHtml(t('teamDefault', { n: idx + 1 }))}"
          aria-label="${escapeHtml(t('teamNamePlaceholder'))}"
        />
        ${state.teams.length > 2
          ? `<button type="button" class="team-remove-btn" data-remove-idx="${idx}" aria-label="${escapeHtml(t('removeTeam'))}">×</button>`
          : ''}
      </div>
    `).join('');

    $$('input', list).forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.teamIdx);
        state.teams[idx].name = e.target.value;
      });
    });

    $$('.team-remove-btn', list).forEach((btn) => {
      btn.addEventListener('click', () => {
        GameAudio.tap();
        const idx = Number(btn.dataset.removeIdx);
        state.teams.splice(idx, 1);
        renderTeamsEditor();
      });
    });

    $('#add-team-btn').disabled = state.teams.length >= MAX_TEAMS;
  }

  async function requestMotionPermission() {
    GameAudio.unlock();
    const status = $('#motion-status');
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res === 'granted') {
          state.motionEnabled = true;
          status.textContent = t('motionEnabled');
          status.classList.add('is-ready');
          GameAudio.correct();
        } else {
          state.motionEnabled = false;
          status.textContent = t('motionFallback');
          status.classList.remove('is-ready');
        }
      } else if (typeof DeviceOrientationEvent !== 'undefined') {
        state.motionEnabled = true;
        status.textContent = t('motionEnabled');
        status.classList.add('is-ready');
        GameAudio.correct();
      }
    } catch (_) {
      status.textContent = t('motionFallback');
      status.classList.remove('is-ready');
    }
  }

  // ---------- Match Lifecycle ----------
  function startNewMatch() {
    GameAudio.unlock();
    const deck = getDeckById(state.selectedDeckId);
    const pool = filterCards(deck.cards, state.setupDiff);
    if (pool.length === 0) {
      const alert = $('#setup-alert');
      alert.textContent = t('noCardsAlert');
      alert.hidden = false;
      return;
    }
    $('#setup-alert').hidden = true;
    GameAudio.tap();

    state.teams.forEach((team) => { team.score = 0; });
    state.currentTurnIndex = 0;
    state.totalTurns = state.mode === 'solo' ? 1 : state.teams.length * state.roundsPerTeam;
    state.usedCardKeys = new Set();
    state.totalCardsPlayed = 0;
    state.currentStreak = 0;
    state.bestStreak = 0;

    showReadyScreen();
  }

  function activeTeam() {
    if (state.mode === 'solo') {
      return { name: t('appName'), color: '#1E3A5F', score: 0 };
    }
    const idx = state.currentTurnIndex % state.teams.length;
    const team = state.teams[idx];
    return { ...team, displayName: getTeamDisplayName(team, idx), idx };
  }

  function showReadyScreen() {
    stopAllTimers();
    const deck = getDeckById(state.selectedDeckId);
    const team = activeTeam();

    $('#ready-round-label').textContent = state.mode === 'solo'
      ? t('freeRoundLabel')
      : t('turnLabel', { r: state.currentTurnIndex + 1, t: state.totalTurns });

    $('#ready-team-dot').style.background = team.color;
    $('#ready-team-name').textContent = state.mode === 'solo' ? t('modeSolo') : team.displayName;
    $('#ready-deck-pill').textContent = deckTitle(deck);
    $('#ready-instructions').textContent = state.mode === 'forehead'
      ? t('readyPromptForehead')
      : t('readyPromptTeam');

    showView('view-ready');
  }

  function beginCountdown() {
    GameAudio.unlock();
    stopAllTimers();
    showView('view-countdown');
    const numEl = $('#countdown-num');
    let count = 3;

    const tick = () => {
      numEl.textContent = count > 0 ? String(count) : 'GO!';
      numEl.classList.remove('is-pop');
      void numEl.offsetWidth;
      numEl.classList.add('is-pop');
      GameAudio.countdown(count === 0);

      if (count === 0) {
        state.countdownId = setTimeout(startRoundPlay, 420);
        return;
      }
      count -= 1;
      state.countdownId = setTimeout(tick, 750);
    };
    tick();
  }

  function buildRoundQueue() {
    const deck = getDeckById(state.selectedDeckId);
    const pool = filterCards(deck.cards, state.setupDiff);
    let fresh = pool.filter((c) => !state.usedCardKeys.has(cardKey(c)));
    if (fresh.length < 5) {
      state.usedCardKeys.clear();
      fresh = pool.slice();
    }
    return shuffle(fresh);
  }

  function startRoundPlay() {
    const deck = getDeckById(state.selectedDeckId);
    const team = activeTeam();
    const viewPlay = $('#view-play');

    viewPlay.style.setProperty('--deck-accent', deck.color || '#1E3A5F');
    viewPlay.classList.toggle('is-forehead', state.mode === 'forehead');

    $('#forehead-pass-zone').hidden = state.mode !== 'forehead';
    $('#forehead-correct-zone').hidden = state.mode !== 'forehead';
    $('#tilt-live-hint').hidden = state.mode !== 'forehead';

    $('#play-team-dot').style.background = team.color;
    $('#play-team-name').textContent = state.mode === 'solo' ? t('modeSolo') : team.displayName;

    state.roundQueue = buildRoundQueue();
    state.roundLog = [];
    state.timeLeft = state.timerSeconds;
    state.paused = false;
    state.cardHidden = false;
    state.hintOpen = false;
    state.scoringLock = false;
    state.tiltNeutralArmed = true;

    updateScoreChip();
    updateTimerUI();
    $('#btn-undo').disabled = true;

    showNextCard();
    showView('view-play');

    state.timerId = setInterval(() => {
      if (state.paused) return;
      state.timeLeft -= 1;
      updateTimerUI();
      if (state.timeLeft <= 10 && state.timeLeft > 0) {
        GameAudio.tick(state.timeLeft <= 5);
      }
      if (state.timeLeft <= 0) {
        finishRound();
      }
    }, 1000);
  }

  function stopAllTimers() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
    if (state.countdownId) {
      clearTimeout(state.countdownId);
      state.countdownId = null;
    }
  }

  function updateScoreChip() {
    const hits = state.roundLog.filter((item) => item.status === 'correct').length;
    $('#play-score-chip').textContent = `${hits} ✓`;
  }

  function updateTimerUI() {
    const textEl = $('#timer-text');
    const progEl = $('#timer-progress');
    const badge = $('#timer-badge');
    const ratio = Math.max(0, state.timeLeft / state.timerSeconds);
    textEl.textContent = String(Math.max(0, state.timeLeft));
    progEl.style.strokeDashoffset = String(TIMER_CIRCUMFERENCE * (1 - ratio));
    badge.classList.toggle('is-warn', state.timeLeft <= 15 && state.timeLeft > 8);
    badge.classList.toggle('is-urgent', state.timeLeft <= 8);
  }

  function pickTwist() {
    if (state.twistMode !== 'mix') return null;
    return ACTION_TWISTS[Math.floor(Math.random() * ACTION_TWISTS.length)];
  }

  function showNextCard() {
    if (state.roundQueue.length === 0) {
      state.roundQueue = buildRoundQueue();
    }
    state.currentCard = state.roundQueue.shift();
    state.usedCardKeys.add(cardKey(state.currentCard));
    state.currentTwist = pickTwist();
    state.hintOpen = false;
    state.cardHidden = false;
    renderCurrentCard(true);
  }

  function renderCurrentCard(animateIn = false) {
    const card = state.currentCard;
    if (!card) return;
    const cardEl = $('#charade-card');
    const word = cardWord(card);
    const wordEl = $('#card-word');

    wordEl.textContent = word;
    wordEl.classList.toggle('is-long', word.length > 18);

    const ref = cardRef(card);
    $('#card-ref').textContent = ref;
    $('#card-ref').hidden = !ref;

    const hint = cardHint(card);
    const hintBtn = $('#hint-toggle-btn');
    const hintBox = $('#card-hint-box');
    hintBtn.hidden = !hint;
    hintBox.textContent = hint;
    hintBox.hidden = !state.hintOpen || !hint;
    hintBtn.classList.toggle('is-active', state.hintOpen);

    const twistBadge = $('#card-twist-badge');
    if (state.currentTwist) {
      twistBadge.hidden = false;
      twistBadge.style.background = state.currentTwist.color;
      twistBadge.textContent = t(state.currentTwist.key);
    } else {
      twistBadge.hidden = true;
    }

    $('#card-diff-label').textContent = diffLabel(card.diff || 'easy');
    $('#card-covered').hidden = !state.cardHidden;
    $('#card-body').style.visibility = state.cardHidden ? 'hidden' : 'visible';
    $('#hide-card-label').textContent = state.cardHidden ? t('showCardBtn') : t('hideCardBtn');

    $('#stamp-correct').classList.remove('is-visible');
    $('#stamp-pass').classList.remove('is-visible');
    cardEl.style.transform = '';
    cardEl.classList.remove('anim-correct', 'anim-pass');

    if (animateIn) {
      cardEl.classList.remove('anim-in');
      void cardEl.offsetWidth;
      cardEl.classList.add('anim-in');
    }
  }

  function scoreCurrentCard(status) {
    if (state.paused || state.scoringLock || !state.currentCard) return;
    state.scoringLock = true;

    const cardEl = $('#charade-card');
    const viewPlay = $('#view-play');
    const isCorrect = status === 'correct';

    state.roundLog.push({
      card: state.currentCard,
      status,
      twist: state.currentTwist
    });
    state.totalCardsPlayed += 1;

    if (isCorrect) {
      state.currentStreak += 1;
      if (state.currentStreak > state.bestStreak) state.bestStreak = state.currentStreak;
      GameAudio.correct();
      $('#stamp-correct').classList.add('is-visible');
      cardEl.classList.add('anim-correct');
      viewPlay.classList.remove('flash-correct', 'flash-pass');
      void viewPlay.offsetWidth;
      viewPlay.classList.add('flash-correct');
    } else {
      state.currentStreak = 0;
      GameAudio.pass();
      $('#stamp-pass').classList.add('is-visible');
      cardEl.classList.add('anim-pass');
      viewPlay.classList.remove('flash-correct', 'flash-pass');
      void viewPlay.offsetWidth;
      viewPlay.classList.add('flash-pass');
    }

    updateScoreChip();
    $('#btn-undo').disabled = state.roundLog.length === 0;

    setTimeout(() => {
      state.scoringLock = false;
      if (state.timerId) {
        showNextCard();
      }
    }, 220);
  }

  function undoLastCard() {
    if (state.paused || state.scoringLock || state.roundLog.length === 0) return;
    GameAudio.tap();
    const last = state.roundLog.pop();
    state.totalCardsPlayed = Math.max(0, state.totalCardsPlayed - 1);
    if (state.currentCard) {
      state.roundQueue.unshift(state.currentCard);
    }
    state.currentCard = last.card;
    state.currentTwist = last.twist;
    state.hintOpen = false;
    state.cardHidden = false;
    // Recompute current streak from roundLog tail
    let tail = 0;
    for (let i = state.roundLog.length - 1; i >= 0; i--) {
      if (state.roundLog[i].status === 'correct') tail += 1;
      else break;
    }
    state.currentStreak = tail;
    updateScoreChip();
    $('#btn-undo').disabled = state.roundLog.length === 0;
    renderCurrentCard(true);
  }

  function finishRound() {
    stopAllTimers();
    GameAudio.roundEnd();

    const hits = state.roundLog.filter((item) => item.status === 'correct').length;
    if (state.mode !== 'solo') {
      const idx = state.currentTurnIndex % state.teams.length;
      state.teams[idx].score += hits;
    }

    renderRecap();
    showView('view-recap');
  }

  function renderRecap() {
    const team = activeTeam();
    const hits = state.roundLog.filter((item) => item.status === 'correct').length;
    const passes = state.roundLog.filter((item) => item.status === 'pass').length;

    $('#recap-team-dot').style.background = team.color;
    $('#recap-team-name').textContent = state.mode === 'solo' ? t('modeSolo') : team.displayName;
    $('#recap-correct-num').textContent = String(hits);
    $('#recap-pass-num').textContent = String(passes);
    $('#recap-correct-label').textContent = t('gotItBtn');
    $('#recap-pass-label').textContent = t('passBtn');

    // Mini scoreboard
    const board = $('#mini-scoreboard');
    if (state.mode === 'solo') {
      board.hidden = true;
    } else {
      board.hidden = false;
      const maxScore = Math.max(...state.teams.map((tm) => tm.score));
      board.innerHTML = state.teams.map((tm, i) => `
        <div class="mini-score-card ${tm.score === maxScore && maxScore > 0 ? 'is-leader' : ''}">
          <span class="mini-score-team">
            <span class="team-dot" style="background:${tm.color}"></span>
            <span>${escapeHtml(getTeamDisplayName(tm, i))}</span>
          </span>
          <span class="mini-score-val">${tm.score}</span>
        </div>
      `).join('');
    }

    // Editable card recap
    const list = $('#recap-cards');
    list.innerHTML = state.roundLog.map((item, idx) => {
      const isOk = item.status === 'correct';
      const ref = cardRef(item.card);
      return `
        <li>
          <button type="button" class="recap-card-item ${isOk ? 'is-correct' : 'is-pass'}" data-log-idx="${idx}">
            <span class="recap-card-text">
              <strong>${escapeHtml(cardWord(item.card))}</strong>
              ${ref ? `<small>${escapeHtml(ref)}</small>` : ''}
            </span>
            <span class="recap-card-status">${isOk ? t('gotItBtn') : t('passBtn')}</span>
          </button>
        </li>
      `;
    }).join('');

    $$('.recap-card-item', list).forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.logIdx);
        const item = state.roundLog[idx];
        const prev = item.status;
        item.status = prev === 'correct' ? 'pass' : 'correct';
        if (state.mode !== 'solo') {
          const teamIdx = state.currentTurnIndex % state.teams.length;
          state.teams[teamIdx].score += item.status === 'correct' ? 1 : -1;
        }
        GameAudio.tap();
        renderRecap();
      });
    });

    const isLastTurn = state.currentTurnIndex + 1 >= state.totalTurns;
    $('#recap-next-btn').textContent = state.mode === 'solo'
      ? t('playAgainBtn')
      : (isLastTurn ? t('seeFinalBtn') : t('nextTurnBtn'));
  }

  function advanceFromRecap() {
    GameAudio.tap();
    if (state.mode === 'solo') {
      showReadyScreen();
      return;
    }
    state.currentTurnIndex += 1;
    if (state.currentTurnIndex >= state.totalTurns) {
      showWinnerScreen();
    } else {
      showReadyScreen();
    }
  }

  function showWinnerScreen() {
    const sorted = state.teams
      .map((tm, idx) => ({ ...tm, displayName: getTeamDisplayName(tm, idx) }))
      .sort((a, b) => b.score - a.score);

    const topScore = sorted[0].score;
    const winners = sorted.filter((tm) => tm.score === topScore);

    if (winners.length > 1) {
      $('#winner-eyebrow').textContent = t('tieTitle');
      $('#winner-name').textContent = winners.map((w) => w.displayName).join(' & ');
    } else {
      $('#winner-eyebrow').textContent = t('winnerTitle');
      $('#winner-name').textContent = winners[0].displayName;
    }

    $('#winner-total-cards').textContent = String(state.totalCardsPlayed);
    $('#winner-best-streak').textContent = String(state.bestStreak);

    $('#standings-list').innerHTML = sorted.map((tm, i) => `
      <div class="standing-row ${tm.score === topScore ? 'is-first' : ''}">
        <span class="standing-rank">${i + 1}</span>
        <span class="standing-name">
          <span class="team-dot" style="background:${tm.color}"></span>
          <span>${escapeHtml(tm.displayName)}</span>
        </span>
        <span class="standing-score">${tm.score} ${t('pts')}</span>
      </div>
    `).join('');

    showView('view-winner');
    GameAudio.fanfare();
    launchConfetti();
  }

  // ---------- Confetti Canvas ----------
  function launchConfetti() {
    const canvas = $('#confetti-canvas');
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const colors = ['#1E3A5F', '#E2A738', '#C84E36', '#2B6F4E', '#F4C864', '#6D3D63'];
    const particles = Array.from({ length: 120 }, () => ({
      x: Math.random() * window.innerWidth,
      y: -20 - Math.random() * window.innerHeight * 0.4,
      w: 7 + Math.random() * 7,
      h: 5 + Math.random() * 5,
      vx: (Math.random() - 0.5) * 4.5,
      vy: 2.5 + Math.random() * 4.2,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));

    let frame = 0;
    function step() {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.05;
        p.rot += p.vrot;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      frame += 1;
      if (frame < 190) {
        requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      }
    }
    requestAnimationFrame(step);
  }

  // ---------- Custom Cards Manager ----------
  function renderCustomModalList() {
    $('#custom-count-text').textContent = t('customCountText', { n: state.customCards.length });
    $('#custom-play-btn').disabled = state.customCards.length === 0;
    $('#custom-clear-btn').hidden = state.customCards.length === 0;

    const list = $('#custom-cards-list');
    list.innerHTML = state.customCards.map((card, idx) => `
      <li class="custom-card-row">
        <div>
          <strong>${escapeHtml(card.word)}</strong>
          ${(card.hint || card.ref) ? `<small>${escapeHtml([card.hint, card.ref].filter(Boolean).join(' · '))}</small>` : ''}
        </div>
        <button type="button" class="btn btn-ghost btn-sm" data-del-idx="${idx}">${escapeHtml(t('customDeleteBtn'))}</button>
      </li>
    `).join('');

    $$('[data-del-idx]', list).forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.delIdx);
        state.customCards.splice(idx, 1);
        saveCustomCards();
        renderCustomModalList();
        renderDeckGrid();
      });
    });
  }

  // ---------- Swipe Gestures ----------
  function bindSwipeControls() {
    const card = $('#charade-card');
    let startX = null;
    let deltaX = 0;

    card.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      startX = e.clientX;
      deltaX = 0;
      card.style.transition = 'none';
    });

    card.addEventListener('pointermove', (e) => {
      if (startX === null || state.paused || state.scoringLock) return;
      deltaX = e.clientX - startX;
      card.style.transform = `translateX(${deltaX}px) rotate(${deltaX * 0.04}deg)`;
      $('#stamp-correct').classList.toggle('is-visible', deltaX > 65);
      $('#stamp-pass').classList.toggle('is-visible', deltaX < -65);
    });

    function release() {
      if (startX === null) return;
      card.style.transition = '';
      if (deltaX > 95) {
        scoreCurrentCard('correct');
      } else if (deltaX < -95) {
        scoreCurrentCard('pass');
      } else {
        card.style.transform = '';
        $('#stamp-correct').classList.remove('is-visible');
        $('#stamp-pass').classList.remove('is-visible');
      }
      startX = null;
      deltaX = 0;
    }

    card.addEventListener('pointerup', release);
    card.addEventListener('pointercancel', release);
  }

  // ---------- Forehead Tilt Sensor ----------
  function bindTiltSensor() {
    window.addEventListener('deviceorientation', (e) => {
      if (state.mode !== 'forehead' || !state.timerId || state.paused || state.scoringLock) return;
      // On forehead (landscape or portrait), gamma/beta tilt varies; check beta cleanly for portrait upright tilt
      const beta = e.beta;
      if (typeof beta !== 'number') return;

      // Holding phone upright facing outward is ~90deg
      if (beta >= 65 && beta <= 115) {
        state.tiltNeutralArmed = true;
        return;
      }
      if (!state.tiltNeutralArmed) return;

      // Tilt forward / face down toward floor -> Got It
      if (beta < 35 && beta > -30) {
        state.tiltNeutralArmed = false;
        scoreCurrentCard('correct');
      } else if (beta > 138) {
        // Tilt backward / face up toward ceiling -> Pass
        state.tiltNeutralArmed = false;
        scoreCurrentCard('pass');
      }
    });
  }

  // ---------- Event Bindings ----------
  function bindEvents() {
    // Header
    $('#brand-home-btn').addEventListener('click', () => {
      GameAudio.tap();
      stopAllTimers();
      showView('view-home');
    });

    $('#lang-toggle-btn').addEventListener('click', () => {
      GameAudio.unlock();
      GameAudio.tap();
      state.lang = state.lang === 'en' ? 'es' : 'en';
      localStorage.setItem('bc_lang', state.lang);
      applyI18n();
      if (state.currentCard && $('#view-play').classList.contains('is-active')) {
        renderCurrentCard(false);
      }
    });

    $('#sound-toggle-btn').addEventListener('click', () => {
      GameAudio.toggleMute();
      updateSoundIcon();
      GameAudio.tap();
    });

    $('#how-to-play-btn').addEventListener('click', () => {
      GameAudio.tap();
      openModal('modal-how');
    });

    // Modals close
    $$('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    $$('.modal-backdrop').forEach((bd) => {
      bd.addEventListener('click', (e) => {
        if (e.target === bd && bd.id !== 'modal-pause') bd.hidden = true;
      });
    });

    // Home actions
    $('#play-mix-btn').addEventListener('click', () => {
      GameAudio.unlock();
      GameAudio.tap();
      state.selectedDeckId = 'mix';
      state.setupDiff = state.homeDiff;
      openSetup();
    });

    $('#hero-nativity-btn').addEventListener('click', () => {
      GameAudio.unlock();
      GameAudio.tap();
      state.selectedDeckId = 'nativity';
      state.setupDiff = state.homeDiff;
      openSetup();
    });

    $('#open-custom-btn').addEventListener('click', () => {
      GameAudio.tap();
      renderCustomModalList();
      openModal('modal-custom');
    });

    $$('#home-diff-filter .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        GameAudio.tap();
        state.homeDiff = btn.dataset.diff;
        $$('#home-diff-filter .seg-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
        renderDeckGrid();
      });
    });

    // Setup actions
    $('#setup-back-btn').addEventListener('click', () => {
      GameAudio.tap();
      showView('view-home');
    });

    $$('#mode-selector .choice-card').forEach((card) => {
      card.addEventListener('click', () => {
        GameAudio.tap();
        state.mode = card.dataset.mode;
        syncSetupControls();
      });
    });

    $$('#timer-selector .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        GameAudio.tap();
        state.timerSeconds = Number(btn.dataset.time);
        syncSetupControls();
      });
    });

    $$('#setup-diff-selector .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        GameAudio.tap();
        state.setupDiff = btn.dataset.diff;
        $('#setup-alert').hidden = true;
        syncSetupControls();
        renderSetupDeckBanner();
      });
    });

    $$('#twist-selector .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        GameAudio.tap();
        state.twistMode = btn.dataset.twist;
        syncSetupControls();
      });
    });

    $$('#rounds-selector .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        GameAudio.tap();
        state.roundsPerTeam = Number(btn.dataset.rounds);
        syncSetupControls();
      });
    });

    $('#add-team-btn').addEventListener('click', () => {
      if (state.teams.length >= MAX_TEAMS) return;
      GameAudio.tap();
      const usedColors = new Set(state.teams.map((tm) => tm.color));
      const nextColor = TEAM_COLORS.find((c) => !usedColors.has(c))
        || TEAM_COLORS[state.teams.length % TEAM_COLORS.length];
      state.teams.push({
        id: Date.now() + Math.random(),
        name: '',
        color: nextColor,
        score: 0
      });
      renderTeamsEditor();
    });

    $('#enable-motion-btn').addEventListener('click', requestMotionPermission);
    $('#start-game-btn').addEventListener('click', startNewMatch);

    // Ready & Countdown
    $('#ready-go-btn').addEventListener('click', beginCountdown);
    $('#ready-cancel-btn').addEventListener('click', () => {
      GameAudio.tap();
      stopAllTimers();
      showView('view-setup');
    });

    // Active Play controls
    $('#btn-correct').addEventListener('click', () => scoreCurrentCard('correct'));
    $('#btn-pass').addEventListener('click', () => scoreCurrentCard('pass'));
    $('#forehead-correct-zone').addEventListener('click', () => scoreCurrentCard('correct'));
    $('#forehead-pass-zone').addEventListener('click', () => scoreCurrentCard('pass'));
    $('#btn-undo').addEventListener('click', undoLastCard);

    $('#hint-toggle-btn').addEventListener('click', () => {
      GameAudio.tap();
      state.hintOpen = !state.hintOpen;
      renderCurrentCard(false);
    });

    $('#hide-card-btn').addEventListener('click', () => {
      GameAudio.tap();
      state.cardHidden = !state.cardHidden;
      renderCurrentCard(false);
    });

    $('#card-covered').addEventListener('click', () => {
      GameAudio.tap();
      state.cardHidden = false;
      renderCurrentCard(false);
    });

    $('#play-pause-btn').addEventListener('click', () => {
      GameAudio.tap();
      state.paused = true;
      openModal('modal-pause');
    });

    $('#pause-resume-btn').addEventListener('click', () => {
      GameAudio.tap();
      closeModal('modal-pause');
      state.paused = false;
    });

    $('#pause-quit-btn').addEventListener('click', () => {
      GameAudio.tap();
      closeModal('modal-pause');
      stopAllTimers();
      showView('view-home');
    });

    $('#play-end-btn').addEventListener('click', finishRound);

    // Keyboard shortcuts for living-room laptop / TV play
    window.addEventListener('keydown', (e) => {
      if (!$('#view-play').classList.contains('is-active') || state.paused) return;
      if (e.code === 'ArrowRight' || e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        scoreCurrentCard('correct');
      } else if (e.code === 'ArrowLeft' || e.code === 'ArrowDown') {
        e.preventDefault();
        scoreCurrentCard('pass');
      } else if (e.code === 'KeyH') {
        e.preventDefault();
        state.hintOpen = !state.hintOpen;
        renderCurrentCard(false);
      } else if (e.code === 'KeyZ' || e.code === 'Backspace') {
        e.preventDefault();
        undoLastCard();
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        state.paused = true;
        openModal('modal-pause');
      }
    });

    // Recap & Winner
    $('#recap-next-btn').addEventListener('click', advanceFromRecap);
    $('#recap-menu-btn').addEventListener('click', () => {
      GameAudio.tap();
      showView('view-home');
    });

    $('#winner-replay-btn').addEventListener('click', startNewMatch);
    $('#winner-home-btn').addEventListener('click', () => {
      GameAudio.tap();
      showView('view-home');
    });

    // Custom Deck Form
    $('#custom-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const word = $('#custom-word-input').value.trim();
      if (!word) return;
      const hint = $('#custom-hint-input').value.trim();
      const ref = $('#custom-ref-input').value.trim();
      state.customCards.unshift({ word, hint, ref });
      saveCustomCards();
      $('#custom-form').reset();
      GameAudio.correct();
      renderCustomModalList();
      renderDeckGrid();
      $('#custom-word-input').focus();
    });

    $('#custom-clear-btn').addEventListener('click', () => {
      state.customCards = [];
      saveCustomCards();
      renderCustomModalList();
      renderDeckGrid();
    });

    $('#custom-play-btn').addEventListener('click', () => {
      closeModal('modal-custom');
      state.selectedDeckId = 'custom';
      state.setupDiff = 'all';
      openSetup();
    });

    bindSwipeControls();
    bindTiltSensor();
  }

  // ---------- Init ----------
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  bindEvents();
  applyI18n();
})();

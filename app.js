// ============================================================================
// 福東國小｜期末兌獎大富翁 核心互動邏輯（簡潔直覺、自動存檔）
// ============================================================================

(function () {
  const STORAGE_KEY = 'prize_monopoly_schools_v2';
  const LEGACY_STORAGE_KEY = 'fudong_prize_monopoly_v1';
  const TILES = window.BOARD_TILES || [];
  const QUESTIONS = window.PAST_EXAM_QUESTIONS || [];
  const TASKS = window.CLASSROOM_TASKS || [];
  const ROSTERS = window.SCHOOL_ROSTERS || {};

  const EXTRA_AVATARS = ['🐸', '🐥', '🦖', '🚀', '⭐', '🐢'];
  const EXTRA_COLORS = ['#14b8a6', '#f43f5e', '#6366f1', '#84cc16', '#0ea5e9', '#d946ef'];
  const DICE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

  function createSchoolState(schoolId) {
    const roster = ROSTERS[schoolId] || ROSTERS.fudong;
    return {
      players: roster.students.map((s) => ({
        id: s.id,
        name: s.name,
        avatar: s.avatar,
        color: s.color,
        active: true,
        pos: 0,
        scratchCards: 0,
        smallGifts: 0,
        snacks: 0,
        quizCorrect: 0,
        rewardLog: []
      })),
      currentIdx: 0,
      usedQuizIdx: [],
      usedTaskIdx: []
    };
  }

  function normalizeSchoolState(st, schoolId) {
    if (!st || !Array.isArray(st.players) || st.players.length === 0) {
      return createSchoolState(schoolId);
    }
    st.players.forEach((p) => {
      if (typeof p.scratchCards !== 'number') p.scratchCards = 0;
      if (typeof p.smallGifts !== 'number') p.smallGifts = 0;
      if (typeof p.snacks !== 'number') p.snacks = 0;
      if (typeof p.quizCorrect !== 'number') p.quizCorrect = 0;
      if (!Array.isArray(p.rewardLog)) p.rewardLog = [];
    });
    if (!Array.isArray(st.usedQuizIdx)) st.usedQuizIdx = [];
    if (!Array.isArray(st.usedTaskIdx)) st.usedTaskIdx = [];
    return st;
  }

  function loadAllState() {
    const fresh = {
      activeSchool: 'fudong',
      zhuyinOn: true,
      schools: {
        fudong: createSchoolState('fudong'),
        yancheng: createSchoolState('yancheng')
      }
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.schools) {
          fresh.activeSchool = ROSTERS[parsed.activeSchool] ? parsed.activeSchool : 'fudong';
          fresh.zhuyinOn = parsed.zhuyinOn !== false;
          fresh.schools.fudong = normalizeSchoolState(parsed.schools.fudong, 'fudong');
          fresh.schools.yancheng = normalizeSchoolState(parsed.schools.yancheng, 'yancheng');
          return fresh;
        }
      }
      // 向下相容：若有舊版福東國小紀錄則自動接續
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        if (legacy && Array.isArray(legacy.players) && legacy.players.length > 0) {
          fresh.zhuyinOn = legacy.zhuyinOn !== false;
          fresh.schools.fudong = normalizeSchoolState(legacy, 'fudong');
        }
      }
    } catch (e) {}
    return fresh;
  }

  let appState = loadAllState();
  let state = appState.schools[appState.activeSchool];
  let isRolling = false;

  function currentSchoolLabel() {
    return (ROSTERS[appState.activeSchool] && ROSTERS[appState.activeSchool].label) || '福東國小';
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    } catch (e) {}
  }

  function switchSchool(schoolId) {
    if (isRolling || !ROSTERS[schoolId] || appState.activeSchool === schoolId) return;
    appState.activeSchool = schoolId;
    state = appState.schools[schoolId];
    highlightTile(-1);
    diceBox.textContent = '🎲';
    diceStatus.textContent = `已切換至【${currentSchoolLabel()}】，輪到 ${getCurrentPlayer().name} 擲骰子！`;
    saveState();
    renderAll();
  }

  function activePlayers() {
    const list = state.players.filter((p) => p.active);
    return list.length > 0 ? list : state.players;
  }

  function getCurrentPlayer() {
    const list = activePlayers();
    if (state.currentIdx >= list.length || state.currentIdx < 0) state.currentIdx = 0;
    return list[state.currentIdx];
  }

  // DOM 參照
  const playersBar = document.getElementById('playersBar');
  const monopolyBoard = document.getElementById('monopolyBoard');
  const turnBanner = document.getElementById('turnBanner');
  const turnAvatar = document.getElementById('turnAvatar');
  const turnName = document.getElementById('turnName');
  const diceBox = document.getElementById('diceBox');
  const diceStatus = document.getElementById('diceStatus');
  const btnRollDice = document.getElementById('btnRollDice');
  const btnNextTurn = document.getElementById('btnNextTurn');
  const btnShowSummary = document.getElementById('btnShowSummary');
  const btnToggleZhuyin = document.getElementById('btnToggleZhuyin');
  const btnManagePlayers = document.getElementById('btnManagePlayers');
  const btnResetGame = document.getElementById('btnResetGame');

  const schoolSwitch = document.getElementById('schoolSwitch');
  const summarySchoolBadge = document.getElementById('summarySchoolBadge');
  const rosterSchoolBadge = document.getElementById('rosterSchoolBadge');
  const summaryModal = document.getElementById('summaryModal');
  const summaryTotalsBar = document.getElementById('summaryTotalsBar');
  const summaryTableBody = document.getElementById('summaryTableBody');

  function awardPrize(player, prizeType, reason) {
    if (!Array.isArray(player.rewardLog)) player.rewardLog = [];
    if (prizeType === 'scratch') {
      player.scratchCards = (player.scratchCards || 0) + 1;
      player.rewardLog.push(`🎫 刮刮卡（${reason}）`);
    } else if (prizeType === 'gift') {
      player.smallGifts = (player.smallGifts || 0) + 1;
      player.rewardLog.push(`🎁 自選小獎品（${reason}）`);
    } else if (prizeType === 'snack') {
      player.snacks = (player.snacks || 0) + 1;
      player.rewardLog.push(`🍬 小零食（${reason}）`);
    }
    saveState();
  }

  const eventModal = document.getElementById('eventModal');
  const eventHead = document.getElementById('eventHead');
  const eventBadge = document.getElementById('eventBadge');
  const eventTitle = document.getElementById('eventTitle');
  const eventBody = document.getElementById('eventBody');
  const eventFoot = document.getElementById('eventFoot');

  const playersModal = document.getElementById('playersModal');
  const rosterChecklist = document.getElementById('rosterChecklist');
  const newPlayerInput = document.getElementById('newPlayerInput');

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ================= 繪製棋盤 16 格（只建一次，棋子動態更新） =================
  function initBoardTiles() {
    TILES.forEach((t) => {
      const el = document.createElement('div');
      el.className = `tile tile-${t.type}`;
      el.id = `tile-${t.id}`;
      el.style.gridRow = String(t.row);
      el.style.gridColumn = String(t.col);
      el.innerHTML = `
        <span class="tile-num">${t.id === 0 ? 'START' : t.id}</span>
        <div class="tile-icon">${t.icon}</div>
        <div class="tile-title">${esc(t.title)}</div>
        <div class="tile-sub">${esc(t.sub)}</div>
        <div class="tile-pawns" id="pawns-${t.id}"></div>
      `;
      monopolyBoard.appendChild(el);
    });
  }

  function renderPlayersBar() {
    const list = activePlayers();
    const cur = getCurrentPlayer();
    playersBar.style.setProperty('--player-cols', String(Math.max(1, Math.min(list.length, 8))));
    playersBar.innerHTML = '';
    list.forEach((p, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'player-chip' + (p.id === cur.id ? ' active' : '');
      btn.style.setProperty('--p-color', p.color);
      btn.innerHTML = `
        <span class="pc-avatar">${p.avatar}</span>
        <div class="pc-meta">
          <div class="pc-name">${esc(p.name)}</div>
          <div class="pc-score">🎫${p.scratchCards || 0} 🎁${p.smallGifts || 0} 🍬${p.snacks || 0}</div>
        </div>
      `;
      btn.addEventListener('click', () => {
        if (isRolling) return;
        state.currentIdx = idx;
        saveState();
        renderAll();
      });
      playersBar.appendChild(btn);
    });
  }

  function renderPawns() {
    const cur = getCurrentPlayer();
    TILES.forEach((t) => {
      const box = document.getElementById(`pawns-${t.id}`);
      if (box) box.innerHTML = '';
    });
    activePlayers().forEach((p) => {
      const box = document.getElementById(`pawns-${p.pos}`);
      if (!box) return;
      const dot = document.createElement('span');
      dot.className = 'pawn' + (p.id === cur.id ? ' active-pawn' : '');
      dot.style.setProperty('--p-color', p.color);
      dot.title = p.name;
      dot.textContent = p.avatar;
      box.appendChild(dot);
    });
  }

  function renderCenter() {
    const cur = getCurrentPlayer();
    turnBanner.style.setProperty('--p-color', cur.color);
    turnAvatar.textContent = cur.avatar;
    turnName.textContent = cur.name;
    btnRollDice.disabled = isRolling;
    btnNextTurn.disabled = isRolling;
  }

  function applyZhuyinUI() {
    document.body.classList.toggle('zhuyin-on', appState.zhuyinOn);
    btnToggleZhuyin.textContent = appState.zhuyinOn ? '🔤 注音：開' : '🔤 注音：關';
  }

  function renderSchoolSwitch() {
    if (!schoolSwitch) return;
    schoolSwitch.querySelectorAll('.school-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.school === appState.activeSchool);
    });
  }

  function renderAll() {
    applyZhuyinUI();
    renderSchoolSwitch();
    renderPlayersBar();
    renderPawns();
    renderCenter();
  }

  function advanceTurn() {
    const list = activePlayers();
    state.currentIdx = (state.currentIdx + 1) % list.length;
    diceStatus.textContent = `輪到 ${getCurrentPlayer().name} 擲骰子！`;
    saveState();
    renderAll();
  }

  // ================= 抽題／抽任務（不重複循環） =================
  function drawNextQuestion() {
    if (state.usedQuizIdx.length >= QUESTIONS.length) state.usedQuizIdx = [];
    const avail = QUESTIONS.map((_, i) => i).filter((i) => !state.usedQuizIdx.includes(i));
    const pick = avail[Math.floor(Math.random() * avail.length)];
    state.usedQuizIdx.push(pick);
    saveState();
    return QUESTIONS[pick];
  }

  function drawNextTask() {
    if (state.usedTaskIdx.length >= TASKS.length) state.usedTaskIdx = [];
    const avail = TASKS.map((_, i) => i).filter((i) => !state.usedTaskIdx.includes(i));
    const pick = avail[Math.floor(Math.random() * avail.length)];
    state.usedTaskIdx.push(pick);
    saveState();
    return TASKS[pick];
  }

  // ================= 擲骰子與逐步跳格動畫 =================
  function highlightTile(tileId) {
    TILES.forEach((t) => {
      const el = document.getElementById(`tile-${t.id}`);
      if (el) el.classList.toggle('highlight', t.id === tileId);
    });
  }

  function rollDice() {
    if (isRolling) return;
    isRolling = true;
    const player = getCurrentPlayer();
    btnRollDice.disabled = true;
    btnNextTurn.disabled = true;
    diceBox.classList.add('rolling');
    diceStatus.textContent = `${player.name} 正在擲骰子……`;

    let ticks = 0;
    const rollTimer = setInterval(() => {
      const faceIdx = Math.floor(Math.random() * 6);
      diceBox.textContent = DICE_FACES[faceIdx];
      ticks += 1;
      if (ticks >= 10) {
        clearInterval(rollTimer);
        const steps = Math.floor(Math.random() * 6) + 1;
        diceBox.classList.remove('rolling');
        diceBox.textContent = DICE_FACES[steps - 1];
        diceStatus.textContent = `${player.name} 擲出 ${steps} 點！前進 ${steps} 步～`;
        hopSteps(player, steps);
      }
    }, 75);
  }

  function hopSteps(player, stepsLeft) {
    if (stepsLeft <= 0) {
      isRolling = false;
      saveState();
      renderAll();
      setTimeout(() => openTileEvent(player, TILES[player.pos]), 280);
      return;
    }
    player.pos = (player.pos + 1) % TILES.length;
    renderPawns();
    highlightTile(player.pos);
    setTimeout(() => hopSteps(player, stepsLeft - 1), 240);
  }

  // ================= 格子事件彈窗 =================
  function closeEventModal(shouldAdvanceTurn = true) {
    eventModal.hidden = true;
    highlightTile(-1);
    if (shouldAdvanceTurn) {
      advanceTurn();
    } else {
      diceStatus.textContent = `${getCurrentPlayer().name} 獲得再擲一次的機會！`;
      saveState();
      renderAll();
    }
  }

  function openTileEvent(player, tile) {
    eventHead.className = 'modal-head';
    eventBody.innerHTML = '';
    eventFoot.innerHTML = '';

    // 1. 刮刮卡一張
    if (tile.type === 'scratch') {
      eventHead.classList.add('head-scratch');
      eventBadge.textContent = `${player.avatar} ${player.name} 走到第 ${tile.id} 格`;
      eventTitle.textContent = '🎫 恭喜獲得：刮刮卡一張！';
      eventBody.innerHTML = `
        <div class="prize-hero">
          <div class="prize-hero-icon">🎫✨</div>
          <h3 class="prize-hero-title bpmf">太幸運了！獲得刮刮卡 1 張！</h3>
          <p class="prize-hero-sub bpmf">請舉手跟老師領取一張刮刮卡，看看會刮出什麼大獎吧！</p>
        </div>
      `;
      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'btn-confirm';
      okBtn.textContent = '✅ 領取刮刮卡，換下一位 ➔';
      okBtn.addEventListener('click', () => {
        awardPrize(player, 'scratch', `第${tile.id}格刮刮卡`);
        closeEventModal(true);
      });
      eventFoot.appendChild(okBtn);
      eventModal.hidden = false;
      return;
    }

    // 2. 篩選測驗考古題
    if (tile.type === 'quiz') {
      const q = drawNextQuestion();
      eventHead.classList.add('head-quiz');
      eventBadge.textContent = `${player.avatar} ${player.name} 走到第 ${tile.id} 格`;
      eventTitle.textContent = '📝 篩選測驗考古題挑戰';

      eventBody.innerHTML = `
        <div class="quiz-year">${esc(q.year)}</div>
        <div class="quiz-stem bpmf">${esc(q.stem)}</div>
        <div class="quiz-options" id="quizOptionsWrap"></div>
        <div id="quizFeedbackWrap"></div>
      `;

      const optsWrap = eventBody.querySelector('#quizOptionsWrap');
      const fbWrap = eventBody.querySelector('#quizFeedbackWrap');
      let answered = false;

      q.options.forEach((optText, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'quiz-opt-btn bpmf';
        b.textContent = optText;
        b.addEventListener('click', () => {
          if (answered) return;
          answered = true;
          const isRight = idx === q.answer;
          optsWrap.querySelectorAll('.quiz-opt-btn').forEach((btn, bi) => {
            btn.disabled = true;
            if (bi === q.answer) btn.classList.add('correct');
            else if (bi === idx) btn.classList.add('wrong');
          });

          if (isRight) {
            player.quizCorrect += 1;
            fbWrap.innerHTML = `
              <div class="quiz-feedback ok bpmf">
                <strong>🎉 答對了！太厲害了！</strong><br>
                ${esc(q.explain)}<br>
                <b>🎁 請點選要記給 ${esc(player.name)} 的獎品：</b>
              </div>
            `;
            eventFoot.innerHTML = '';
            const mkPrizeBtn = (cls, label, pType) => {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = cls;
              btn.textContent = label;
              btn.addEventListener('click', () => {
                awardPrize(player, pType, `考古題答對`);
                closeEventModal(true);
              });
              return btn;
            };
            eventFoot.appendChild(mkPrizeBtn('btn-sub', '🍬 記小零食', 'snack'));
            eventFoot.appendChild(mkPrizeBtn('btn-sub', '🎁 記自選小獎品', 'gift'));
            eventFoot.appendChild(mkPrizeBtn('btn-confirm', '🎫 記刮刮卡，換下一位 ➔', 'scratch'));
          } else {
            fbWrap.innerHTML = `
              <div class="quiz-feedback no bpmf">
                <strong>💡 差一點點！正確答案是 ${esc(q.options[q.answer])}</strong><br>
                ${esc(q.explain)}<br>
                沒關係，下次一定會答對！
              </div>
            `;
            eventFoot.innerHTML = '';
            const nextBtn = document.createElement('button');
            nextBtn.type = 'button';
            nextBtn.className = 'btn-confirm';
            nextBtn.textContent = '💪 繼續加油，換下一位 ➔';
            nextBtn.addEventListener('click', () => closeEventModal(true));
            eventFoot.appendChild(nextBtn);
          }
          saveState();
          renderPlayersBar();
        });
        optsWrap.appendChild(b);
      });

      const skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.className = 'btn-sub';
      skipBtn.textContent = '先跳過換下一位';
      skipBtn.addEventListener('click', () => closeEventModal(true));
      eventFoot.appendChild(skipBtn);

      eventModal.hidden = false;
      return;
    }

    // 3. 課堂小任務
    if (tile.type === 'task') {
      const task = drawNextTask();
      eventHead.classList.add('head-task');
      eventBadge.textContent = `${player.avatar} ${player.name} 走到第 ${tile.id} 格`;
      eventTitle.textContent = `🎯 課堂小任務：${task.title}`;
      eventBody.innerHTML = `
        <div class="task-hero">
          <div class="task-hero-icon">🌟</div>
          <div class="task-hero-desc bpmf">${esc(task.desc)}</div>
          <div class="task-hero-reward">${esc(task.reward)}</div>
        </div>
      `;
      if (task.allowExtraRoll) {
        const extraBtn = document.createElement('button');
        extraBtn.type = 'button';
        extraBtn.className = 'btn-bonus-roll';
        extraBtn.textContent = '🎲 贏老師！改選再擲一次';
        extraBtn.addEventListener('click', () => closeEventModal(false));
        eventFoot.appendChild(extraBtn);
      }
      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'btn-confirm';
      if (task.rewardType === 'scratch') {
        doneBtn.textContent = '🎫 任務完成！領刮刮卡並換下一位 ➔';
        doneBtn.addEventListener('click', () => {
          awardPrize(player, 'scratch', `任務：${task.title}`);
          closeEventModal(true);
        });
      } else if (task.rewardType === 'gift') {
        doneBtn.textContent = '🎁 任務完成！領自選小獎品 ➔';
        doneBtn.addEventListener('click', () => {
          awardPrize(player, 'gift', `任務：${task.title}`);
          closeEventModal(true);
        });
      } else {
        doneBtn.textContent = '🍬 任務完成！領小零食 ➔';
        doneBtn.addEventListener('click', () => {
          awardPrize(player, 'snack', `任務：${task.title}`);
          closeEventModal(true);
        });
      }
      eventFoot.appendChild(doneBtn);
      eventModal.hidden = false;
      return;
    }

    // 4. 幸運再擲一次
    if (tile.type === 'bonus') {
      eventHead.classList.add('head-bonus');
      eventBadge.textContent = `${player.avatar} ${player.name} 走到第 ${tile.id} 格`;
      eventTitle.textContent = '⭐ 幸運星降臨！免費再擲一次！';
      eventBody.innerHTML = `
        <div class="prize-hero" style="background:linear-gradient(135deg,#faf5ff,#f3e8ff);border-color:#a855f7;">
          <div class="prize-hero-icon">⭐🎲</div>
          <h3 class="prize-hero-title bpmf" style="color:#6b21a8;">太棒了！可以連續再擲一次骰子！</h3>
          <p class="prize-hero-sub bpmf" style="color:#581c87;">看看下一格會抽到刮刮卡還是好玩的任務吧！</p>
        </div>
      `;
      const againBtn = document.createElement('button');
      againBtn.type = 'button';
      againBtn.className = 'btn-bonus-roll';
      againBtn.textContent = '🎲 馬上再擲一次！';
      againBtn.addEventListener('click', () => closeEventModal(false));
      eventFoot.appendChild(againBtn);
      eventModal.hidden = false;
      return;
    }

    // 5. 回到起點
    eventHead.classList.add('head-scratch');
    eventBadge.textContent = `${player.avatar} ${player.name} 回到起點`;
    eventTitle.textContent = '🏁 繞完一整圈！全班拍拍手！';
    eventBody.innerHTML = `
      <div class="prize-hero">
        <div class="prize-hero-icon">🏁🎉</div>
        <h3 class="prize-hero-title bpmf">恭喜繞回起點！獲得小零食一個！</h3>
        <p class="prize-hero-sub bpmf">全班一起給 ${esc(player.name)} 掌聲鼓勵鼓勵！</p>
      </div>
    `;
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'btn-confirm';
    okBtn.textContent = '🍬 領小零食，換下一位 ➔';
    okBtn.addEventListener('click', () => {
      awardPrize(player, 'snack', '繞回起點');
      closeEventModal(true);
    });
    eventFoot.appendChild(okBtn);
    eventModal.hidden = false;
  }

  // ================= 全班得獎總覽彈窗與 CSV 匯出 =================
  function renderSummaryModal() {
    if (summarySchoolBadge) summarySchoolBadge.textContent = `${currentSchoolLabel()}期末兌獎統計`;
    let totScratch = 0;
    let totGift = 0;
    let totSnack = 0;
    let totQuiz = 0;

    summaryTableBody.innerHTML = '';
    state.players.forEach((p) => {
      const sc = p.scratchCards || 0;
      const gf = p.smallGifts || 0;
      const sn = p.snacks || 0;
      const qz = p.quizCorrect || 0;
      totScratch += sc;
      totGift += gf;
      totSnack += sn;
      totQuiz += qz;

      const logText = (p.rewardLog && p.rewardLog.length > 0)
        ? p.rewardLog.join('、')
        : '尚未領獎';
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${p.avatar} ${esc(p.name)}${p.active ? '' : ' <span style="color:#94a3b8;font-weight:500;">(未出席)</span>'}</td>
        <td><span class="cnt-badge ${sc > 0 ? 'has' : 'zero'}">${sc} 張</span></td>
        <td><span class="cnt-badge gift ${gf > 0 ? 'has' : 'zero'}">${gf} 個</span></td>
        <td><span class="cnt-badge snack ${sn > 0 ? 'has' : 'zero'}">${sn} 個</span></td>
        <td><span class="cnt-badge quiz ${qz > 0 ? 'has' : 'zero'}">${qz} 題</span></td>
        <td>${esc(logText)}</td>
      `;
      summaryTableBody.appendChild(tr);
    });

    summaryTotalsBar.innerHTML = `
      <span class="st-pill">🎫 全班刮刮卡：共 ${totScratch} 張</span>
      <span class="st-pill gift">🎁 全班自選小獎品：共 ${totGift} 個</span>
      <span class="st-pill snack">🍬 全班小零食：共 ${totSnack} 個</span>
      <span class="st-pill quiz">📝 考古題答對：共 ${totQuiz} 題</span>
    `;
  }

  btnShowSummary.addEventListener('click', () => {
    renderSummaryModal();
    summaryModal.hidden = false;
  });
  document.getElementById('btnCloseSummary').addEventListener('click', () => {
    summaryModal.hidden = true;
  });
  summaryModal.addEventListener('click', (e) => {
    if (e.target === summaryModal) summaryModal.hidden = true;
  });

  document.getElementById('btnExportSummaryCSV').addEventListener('click', () => {
    const rows = [['學生姓名', '刮刮卡(張)', '自選小獎品(個)', '小零食(個)', '考古題答對(題)', '獲得紀錄明細']];
    state.players.forEach((p) => {
      rows.push([
        p.name,
        p.scratchCards || 0,
        p.smallGifts || 0,
        p.snacks || 0,
        p.quizCorrect || 0,
        (p.rewardLog || []).join('；')
      ]);
    });
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentSchoolLabel()}_期末兌獎大富翁得獎紀錄_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // ================= 出席名單管理 =================
  function renderRosterChecklist() {
    if (rosterSchoolBadge) rosterSchoolBadge.textContent = `${currentSchoolLabel()}名單設定`;
    rosterChecklist.innerHTML = '';
    state.players.forEach((p) => {
      const lbl = document.createElement('label');
      lbl.className = 'roster-item';
      lbl.innerHTML = `
        <input type="checkbox" ${p.active ? 'checked' : ''} />
        <span>${p.avatar} ${esc(p.name)}</span>
      `;
      const cb = lbl.querySelector('input');
      cb.addEventListener('change', () => {
        const activeCount = state.players.filter((x) => x.active).length;
        if (!cb.checked && activeCount <= 1) {
          cb.checked = true;
          alert('至少要保留 1 位學生參與遊戲喔！');
          return;
        }
        p.active = cb.checked;
        saveState();
        renderAll();
      });
      rosterChecklist.appendChild(lbl);
    });
  }

  btnManagePlayers.addEventListener('click', () => {
    renderRosterChecklist();
    playersModal.hidden = false;
  });

  document.getElementById('btnAddPlayer').addEventListener('click', () => {
    const nm = newPlayerInput.value.trim();
    if (!nm) return;
    const idx = state.players.length;
    state.players.push({
      id: 'custom_' + Date.now(),
      name: nm,
      avatar: EXTRA_AVATARS[idx % EXTRA_AVATARS.length],
      color: EXTRA_COLORS[idx % EXTRA_COLORS.length],
      active: true,
      pos: 0,
      scratchCards: 0,
      smallGifts: 0,
      snacks: 0,
      quizCorrect: 0,
      rewardLog: []
    });
    newPlayerInput.value = '';
    saveState();
    renderRosterChecklist();
    renderAll();
  });

  document.getElementById('btnClosePlayers').addEventListener('click', () => {
    playersModal.hidden = true;
  });
  playersModal.addEventListener('click', (e) => {
    if (e.target === playersModal) playersModal.hidden = true;
  });

  // ================= 學校切換、頂部按鈕與擲骰事件 =================
  if (schoolSwitch) {
    schoolSwitch.querySelectorAll('.school-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchSchool(btn.dataset.school));
    });
  }

  btnRollDice.addEventListener('click', rollDice);
  btnNextTurn.addEventListener('click', () => {
    if (!isRolling) advanceTurn();
  });

  btnToggleZhuyin.addEventListener('click', () => {
    appState.zhuyinOn = !appState.zhuyinOn;
    saveState();
    applyZhuyinUI();
  });

  btnResetGame.addEventListener('click', () => {
    const label = currentSchoolLabel();
    if (!confirm(`確定要將【${label}】全部同學的棋子回到起點、重新開始遊戲嗎？（另一間學校的紀錄不會受到影響！）`)) return;
    appState.schools[appState.activeSchool] = createSchoolState(appState.activeSchool);
    state = appState.schools[appState.activeSchool];
    diceBox.textContent = '🎲';
    diceStatus.textContent = `【${label}】已重新開始！按下面按鈕擲骰子出發！`;
    highlightTile(-1);
    saveState();
    renderAll();
  });

  // 啟動初始化
  initBoardTiles();
  renderAll();
})();

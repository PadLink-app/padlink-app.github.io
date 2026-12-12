// PadLink's Class tools panel: the countdown timer, the random name picker, and Students (Student Mode). Shared by the pad (its Class tools
// sheet) and the whiteboard on the PC (its Class button). Both run on the PC, which tells every screen about every
// change ('timer', 'rosters', 'picked' messages), so the iPad, iPhone and whiteboard always agree, whichever was used.
// Exposes window.PadClass.
(() => {
  'use strict';

  // The panel's head: a back arrow (to Home), which class, and where you are. Home's cards and the Right now row lead
  // everywhere, so there's no row of tabs to choose from; the tab buttons stay, hidden, as the screens' switches.
  const TABS = `
    <button class="c-back" id="cBack" type="button" aria-label="Back to Home" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
    <div class="c-title"><small id="cSub">Class tools</small><b id="cTitle">What do you want to do?</b></div>
    <button class="c-setup" id="cSetup" type="button" title="Setup: class lists, joining, students' tools, sounds, polls, the name picker"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>Setup</button>
    <span class="c-tabs" hidden>
    <button data-ctab="home" class="on" role="tab">Home</button>
    <button data-ctab="timer" role="tab">Timer</button>
    <button data-ctab="names" role="tab">Names</button>
    <button data-ctab="students" role="tab">Students</button>
    <button data-ctab="pages" role="tab">Pages and pace</button>
    <button data-ctab="teams" role="tab">Teams</button>
    <button data-ctab="wall" role="tab">Class wall</button>
    <button data-ctab="poll" role="tab">Poll</button>
    </span>`;

  // Student tools: what students can use on their Chromebooks (the teacher switches them on and off any time).
  const STUDENT_TOOLS = [
    ['shapes', 'Shapes'], ['text', 'Text'], ['math', 'Math'], ['notes', 'Sticky notes'],
    ['pictures', 'Pasting pictures'], ['pages', 'Adding and deleting pages'], ['clear', 'Clearing the page'],
    ['hand', 'Raise hand'],
  ];

  const BODY = (deviceSound) => `
      <div class="c-now" id="cNow" role="group" aria-label="Right now"></div>
      <section id="tabHome" hidden>
        <div class="h-lesson" id="hLesson" hidden>
          <span class="h-l-count" id="hlCount" aria-hidden="true"></span>
          <button type="button" class="h-l-text" id="hlGo" title="Go to this poll's page on the whiteboard (it doesn't start it)"><small id="hlEyebrow"></small><b id="hlTitle"></b><span id="hlQ"></span></button>
          <div class="h-l-acts"><button id="hlStart" class="h-primary">Start it</button><button id="hlAll" class="h-secondary">All prepared polls</button></div>
        </div>
        <h3 class="h-title">Ask the class</h3>
        <div class="h-cards">
          <button data-hkind="mc"><b class="h-glyph">ABC</b><span><b>Multiple choice</b><small>A–D, or 2 to 8 choices</small></span></button>
          <button data-hkind="tf"><b class="h-glyph">T F</b><span><b>True or False</b><small>Two big buttons</small></span></button>
          <button data-hkind="yn"><b class="h-glyph">Y N</b><span><b>Yes or No</b><small>Two big buttons</small></span></button>
          <button data-hkind="multi"><b class="h-glyph">A+C</b><span><b>Pick all that fit</b><small>Every answer that fits</small></span></button>
          <button data-hkind="fist"><b class="h-glyph">0–5</b><span><b>Fist to Five</b><small>How well they understand</small></span></button>
          <button data-hkind="cloud"><b class="h-glyph">Wds</b><span><b>Word cloud</b><small>A word or two each</small></span></button>
          <button data-hkind="text"><b class="h-glyph">Aa</b><span><b>Short answer</b><small>A few words</small></span></button>
          <button data-hkind="long"><b class="h-glyph">¶</b><span><b>Long answer</b><small>A paragraph</small></span></button>
          <button data-hkind="num"><b class="h-glyph">123</b><span><b>Number</b><small>Like 12, 3.5 or 3/4</small></span></button>
          <button data-hkind="draw"><b class="h-glyph">Pen</b><span><b>Draw</b><small>On a pad or the page</small></span></button>
        </div>
        <h3 class="h-title">Students</h3>
        <div class="h-cards kids">
          <button data-htool="students"><b class="h-glyph">Join</b><span><b id="hStudentsTitle">Open the class</b><small id="hStudentsSub">Join code, who’s here, let them in</small></span></button>
          <button data-htool="pages"><b class="h-glyph">1–5</b><span><b>Pages and pace</b><small>You lead, or their own pace on the pages you choose</small></span></button>
          <button data-htool="teams"><b class="h-glyph">4×4</b><span><b>Teams</b><small>Home, mixed or random</small></span></button>
          <button data-htool="wall"><b class="h-glyph">Wall</b><span><b>Class wall</b><small>A note each, Notice &amp; Wonder, or Parking lot</small></span></button>
          <button data-htool="boards"><b class="h-glyph">Grid</b><span><b>Their boards</b><small>Every student’s board at once</small></span></button>
        </div>
        <h3 class="h-title">Run the class</h3>
        <div class="h-cards run">
          <button data-htool="timer"><b class="h-glyph">5:00</b><span><b>Timer</b><small>Countdown on the PC screen</small></span></button>
          <button data-htool="names"><b class="h-glyph">?</b><span><b>Pick at random</b><small>A name, a list or numbers</small></span></button>
          <button data-htool="eyes"><b class="h-glyph">Eyes</b><span><b id="hEyesTitle">Eyes up</b><small id="hEyesSub">Cover every screen</small></span></button>
        </div>
      </section>
      <section id="tabSetup" hidden>
        <div class="su-wrap">
          <nav class="su-nav" id="suNav" aria-label="Setup">
            <button type="button" data-su="lists" class="on">Class lists</button>
            <button type="button" data-su="other">Other lists</button>
            <button type="button" data-su="joining">Joining</button>
            <button type="button" data-su="tools">Students can use</button>
            <button type="button" data-su="sounds">Sounds and timer</button>
            <button type="button" data-su="polls">Polls</button>
            <button type="button" data-su="picker">Name picker</button>
          </nav>
          <div class="su-body">
            <div class="su-sec" data-sec="lists">
              <h3>Class lists</h3>
              <p class="note">Each class: its students, and their home team and seat for making teams. Open a class from Students; pick names from Pick a name.</p>
              <div class="su-lists" id="suLists"></div>
              <button type="button" class="su-add" id="suAddList">＋ Add a class</button>
            </div>
            <div class="su-sec" data-sec="other" hidden>
              <h3>Other lists</h3>
              <p class="note">Lists that aren’t students, for Pick at random: group topics, who goes first, stations. They aren’t classes, so students can’t join them.</p>
              <div class="su-lists" id="suOther"></div>
              <button type="button" class="su-add" id="suAddOther">＋ Add a list</button>
            </div>
            <div class="su-sec" data-sec="joining" hidden><h3>Joining</h3><div id="suJoining"></div><p class="note" id="suJoiningNone">Students join through your school network. With Remote mode on (PadLink on the PC), you can choose Remote mode here too.</p></div>
            <div class="su-sec" data-sec="tools" hidden><h3>Students can use</h3><p class="note">Switch a tool off and it disappears from every Chromebook straight away, until you switch it on again.</p><div id="suTools"></div></div>
            <div class="su-sec" data-sec="sounds" hidden><h3>Sounds and timer</h3><div id="suSounds"></div><div id="suTimer"></div></div>
            <div class="su-sec" data-sec="polls" hidden><h3>Polls</h3><div id="suPolls"></div></div>
            <div class="su-sec" data-sec="picker" hidden><h3>Name picker</h3><div id="suPicker"></div></div>
            <div class="su-pc" id="suPc" hidden><button type="button" id="suPcBtn" class="su-add">More PC settings ›</button><p class="note">How often to ask Allow, raise hand rules, picture quality: the PC’s own settings.</p></div>
          </div>
        </div>
      </section>
      <section id="tabTimer" hidden>
        <div class="t-display" id="tDisplay">0:00</div>
        <p class="t-state" id="tState">Shows in the bottom-right corner of the PC screen</p>
        <div class="grid t-presets">
          <button data-secs="30">0:30</button>
          <button data-secs="60">1:00</button>
          <button data-secs="120">2:00</button>
          <button data-secs="180">3:00</button>
          <button data-secs="300">5:00</button>
          <button data-secs="600">10:00</button>
          <button data-secs="900">15:00</button>
          <button data-secs="1800">30:00</button>
        </div>
        <form id="tCustom" class="t-custom">
          <input id="tMin" type="number" inputmode="numeric" min="0" max="599" placeholder="min" aria-label="Minutes">
          <span>:</span>
          <input id="tSec" type="number" inputmode="numeric" min="0" max="59" placeholder="sec" aria-label="Seconds">
          <button type="submit">Start</button>
        </form>
        <div class="chips t-controls">
          <button id="tAdd">+0:30</button>
          <button id="tPause" disabled>Pause</button>
          <button id="tStop" disabled>Stop</button>
        </div>
        <details class="c-more" id="tMore"><summary>Size and chime</summary>
        <div class="n-label">Timer size on the PC screen</div>
        <div class="seg small n-seg" id="tSize" role="radiogroup" aria-label="Timer size on the PC screen">
          <button data-tsize="0" role="radio">Small</button>
          <button data-tsize="1" role="radio">Medium</button>
          <button data-tsize="2" role="radio">Large</button>
        </div>
        <div class="card" style="margin-top: 14px">
          <div class="row">
            <label for="tPcSound">Chime on the PC when time is up (timer and polls)</label>
            <input type="checkbox" class="switch" id="tPcSound" checked>
          </div>${deviceSound ? `
          <div class="row">
            <label for="tPadSound">Chime on this device too</label>
            <input type="checkbox" class="switch" id="tPadSound" checked>
          </div>` : ''}
        </div>
        </details>
      </section>

      <section id="tabNames" hidden>
        <div class="seg n-seg n-source" id="nSource" role="radiogroup" aria-label="Pick from">
          <button type="button" data-src="class" role="radio">A class</button>
          <button type="button" data-src="list" role="radio">A list</button>
          <button type="button" data-src="numbers" role="radio">Numbers</button>
        </div>
        <form class="n-numbers" id="nNumbers" hidden>
          <label>From <input id="nFrom" type="number" inputmode="numeric" min="-999" max="9999" value="1" aria-label="From"></label>
          <label>to <input id="nTo" type="number" inputmode="numeric" min="-999" max="9999" value="30" aria-label="To"></label>
          <button type="submit" id="nSetNums">Use these numbers</button>
          <p class="note" id="nNumsNote">Up to 200 numbers. A new range starts afresh.</p>
        </form>
        <div id="nEmpty" class="n-empty" hidden>
          <p id="nEmptyText">Add a class list, then pick names at random. The picker spins on the PC screen for everyone to see.</p>
          <button id="nAddFirst" class="primary-btn">Add a class</button>
        </div>
        <div id="nMain" hidden>
          <div class="n-roster">
            <select id="nRoster" aria-label="Class"></select>
            <button id="nEdit">Edit</button>
            <button id="nNew" aria-label="Add a class">＋</button>
          </div>
          <button id="nPick" class="pick-btn">Pick a name</button>
          <div class="n-result" id="nResult" aria-live="polite"></div>
          <div class="n-left"><span id="nLeft"></span><button id="nReset" hidden>Start over</button></div>
          <button id="nHide" class="quiet-btn">Hide the picker on the PC</button>
          <details class="c-more" id="nMore"><summary>How it picks</summary>
          <div class="n-label">Show it as</div>
          <div class="seg small n-seg" id="nStyle">
            <button data-style="wheel">Spinning wheel</button>
            <button data-style="flash">Flashing names</button>
          </div>
          <div class="n-label">Who can be picked</div>
          <div class="seg small n-seg" id="nMode">
            <button data-once="1">Everyone once, then repeat</button>
            <button data-once="0">Anyone, every time</button>
          </div>
          <div class="card n-sound">
            <div class="row">
              <label for="nTicking">Ticking sound on the PC while it picks</label>
              <input type="checkbox" class="switch" id="nTicking" checked>
            </div>
          </div>
          </details>
        </div>
        <div id="nChoose" class="n-choose" hidden>
          <div class="n-choose-top"><b>Choose the name</b><button type="button" id="nChooseX" class="n-x" aria-label="Back">✕</button></div>
          <div class="seg small n-seg" id="nChooseMode">
            <button type="button" data-cm="pick">Land on</button>
            <button type="button" data-cm="out">Leave out today</button>
          </div>
          <input id="nFind" type="search" placeholder="Find a name" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Find a name">
          <div id="nChooseList" class="n-choose-list"></div>
          <p class="note" id="nChooseNote"></p>
        </div>
        <form id="nEditor" hidden>
          <div class="n-label" id="nEditorTitle">New class</div>
          <input id="nName" maxlength="60" placeholder="Class name, e.g. Period 3" autocomplete="off">
          <div class="n-table">
            <div class="n-head" aria-hidden="true"><span>Name</span><span>Team</span><span>Seat</span><span></span></div>
            <div id="nRows"></div>
          </div>
          <button type="button" id="nAddRow" class="n-add">＋ Add student</button>
          <p class="note" id="nCount"></p>
          <p class="note n-teamnote">Team and seat are optional: each student's <b>home team</b> and <b>seat</b>, for making teams. To paste a whole list, copy the name column (and the team and seat columns, if you have them) from a spreadsheet and paste into a name box.</p>
          <details class="n-seats">
            <summary>What do the seat numbers mean?</summary>
            <p>One common way: give each level the same seat at every table: <b>1 High, 2 Low-Medium, 3 Low, 4 High-Medium</b>. High and Low sit kitty-corner; shoulder partners are 1 and 2, 3 and 4; face partners are 1 and 4, 2 and 3. PadLink keeps only the numbers, never the levels, and mixed teams stay balanced only if seats mean the same at every table.</p>
          </details>
          <div class="chips">
            <button type="button" id="nCancel">Cancel</button>
            <button type="submit" class="on">Save</button>
          </div>
          <button type="button" id="nDelete" class="quiet-btn danger" hidden>Delete this class</button>
        </form>
      </section>

      <section id="tabStudents" hidden>
        <div id="sClosed">
          <p class="s-need" id="sNeedOpen" hidden></p>
          <p class="note">Students join from their Chromebooks with a code: no app or account. Their boards are kept on your computer during the lesson and deleted when you close the class.</p>
          <div id="sNoLists" class="note" hidden>Add a class list first: ⚙ Setup → Class lists.</div>
          <div id="sPick">
            <div class="n-label">Class list</div>
            <select id="sRoster" class="s-select" aria-label="Class list"></select>
            <div class="n-label">Students start with</div>
            <div class="seg small n-seg" id="sStart" role="radiogroup" aria-label="Students start with">
              <button data-blank="0" role="radio">My lesson pages</button>
              <button data-blank="1" role="radio">Empty boards (I’ll send pages)</button>
            </div>
            <p class="note" id="sStartNote"></p>
            <button id="sOpenBtn" class="pick-btn">Open the class</button>
          </div>
        </div>
        <div id="sOpen" hidden>
          <p class="s-info" data-sv="class" id="sInfo"></p>
          <div id="sHandBox" class="s-box hand" data-sv="class" hidden>
            <div class="s-head"><b id="sHandTitle">Hands up</b><button id="sLowerAll" class="s-small">Lower all</button></div>
            <div class="s-list" id="sHandList"></div>
            <p class="note" id="sHandPcNote" hidden></p>
          </div>
          <div class="s-actions" data-sv="class">
            <button id="sJoinBtn" class="s-act">Show join code</button>
            <button id="sBoards" class="s-act">See their boards</button>
          </div>
          <label class="s-apart s-corner" data-sv="class" id="sCornerRow" hidden><input type="checkbox" id="sCorner"> Class code in the corner of the whiteboard, for late students</label>
          <div class="s-link" data-sv="class" id="sLinkBox" hidden>
            <button id="sCopyLink" class="s-link-btn">📋 Copy student link</button>
            <span id="sLinkText" class="s-link-text" hidden></span>
          </div>
          <p class="note s-link-changed" data-sv="class" id="sLinkChanged" hidden></p>
          <div class="s-box s-compare" data-sv="class pages" id="sCompareBox" hidden><span id="sCompareText"></span><button id="sCompareStop" class="s-small">Stop</button></div>
          <div id="sWaitBox" class="s-box warn" data-sv="class" hidden>
            <div class="s-head"><b id="sWaitTitle">Waiting to be let in</b><button id="sLetIn" class="s-small primary">Let everyone in</button></div>
            <div class="s-list" id="sWaitList"></div>
          </div>
          <details class="s-box s-away" data-sv="class" id="sAwayBox" hidden><summary class="s-head"><b id="sAwayTitle">Not here yet</b></summary><div class="s-chips" id="sAwayList"></div></details>
          <div class="n-label" data-sv="pages">Who turns the pages</div>
          <div class="seg small n-seg" data-sv="pages" id="sPace" role="radiogroup" aria-label="Who turns the pages">
            <button data-own="0" role="radio">👣 You lead</button>
            <button data-own="1" role="radio">🧭 Their own pace</button>
          </div>
          <div class="s-pace-acts" data-sv="pages">
            <button id="sDraw" class="s-act s-draw">✏️ Let them draw</button>
            <button id="sEyes" class="s-act s-eyes" data-sv="eyes" title="Cover every student's screen with Eyes on the teacher (their work stays underneath)">👀 Eyes up</button>
          </div>
          <p class="note" data-sv="pages" id="sPaceNote"></p>
          <div class="s-box s-range" data-sv="pages" id="sRangeBox">
            <div class="s-head"><b>Pages for their own pace</b></div>
            <div class="seg small n-seg" id="sRangeHow" role="radiogroup" aria-label="Pages for their own pace">
              <button type="button" data-range="all" role="radio">Every page</button>
              <button type="button" data-range="some" role="radio">Only these pages</button>
            </div>
            <form class="s-range-form" id="sRangeForm" hidden>
              <label>Page <input id="sRangeFrom" type="number" inputmode="numeric" min="1" max="999" aria-label="From page"></label>
              <label>to <input id="sRangeTo" type="number" inputmode="numeric" min="1" max="999" aria-label="To page"></label>
              <button type="submit" class="s-small primary" id="sRangeSet">Use these pages</button>
            </form>
            <p class="note" id="sRangeNote"></p>
          </div>
          <label class="s-apart" data-sv="pages" id="sKeepRow"><input type="checkbox" id="sKeepDraw"> Keep drawing on when I turn the page</label>
          <label class="s-apart" id="sCheckRow"><input type="checkbox" id="sSelfCheck"> Pages' polls: show ✓ or the right answer as soon as they lock in</label>
          <div class="s-box" data-sv="teams" id="sTeamBox">
            <div class="s-head"><b>Teams</b><button id="sTeamsClear" class="s-small danger" hidden>Clear teams</button></div>
            <div id="sTeamMake">
              <div class="seg small n-seg s-how" id="sHow" role="radiogroup" aria-label="Make teams from">
                <button data-how="home" role="radio">Home teams</button>
                <button data-how="mixed" role="radio">Mixed</button>
                <button data-how="seat" role="radio">Same seats</button>
                <button data-how="random" role="radio">Random</button>
              </div>
              <p class="note" id="sHowNote"></p>
              <label class="s-apart" id="sApartRow"><input type="checkbox" id="sApart" checked> Keep tablemates apart</label>
              <button id="sMakeTeams" class="s-act s-make">Make teams</button>
            </div>
            <div id="sTeamList" class="s-teams" hidden></div>
            <p class="note" id="sTeamHelp" hidden>Tap a name, then another name to swap them, or a team's ＋ to move them there (the first empty seat; their old team closes up). Each Chromebook shows its team and seat.</p>
            <button id="sTeamBoards" class="s-act s-make" hidden>Start team boards</button>
            <p class="note" id="sTeamBoardsNote" hidden></p>
            <div class="s-actions" id="sTeamActs" hidden>
              <button id="sTeamsShow" class="s-act">Show teams</button>
              <button id="sTeamsRemake" class="s-act">Make again</button>
            </div>
          </div>
          <div id="sSendBox" data-sv="pages">
            <button id="sSend" class="pick-btn">Send my page to everyone</button>
            <p class="note">Copies the whiteboard page you’re on onto every student’s board, as a new page to work on.</p>
            <button id="sLessonAll" class="s-act">Send all my lesson pages</button>
            <p class="note">Students started with empty boards. This gives them your lesson pages (not the hidden ones), and from then on the class works as if it had started with them. What they did is kept.</p>
          </div>
          <div class="s-box" data-sv="wall" id="sWallBox">
            <div class="s-head"><b>🗒️ Class wall</b></div>
            <div class="s-actions s-wall-make" id="sWallMakes">
              <button class="s-act" data-layout="grid" title="A sticky note for each student">🗒️ A note each</button>
              <button class="s-act" data-layout="nw" title="Two columns: each student's I notice… and I wonder… notes">👀 Notice &amp; Wonder</button>
              <button class="s-act" data-layout="lot" title="Students add their ideas or questions, one per note, up to 5 each; you drag them into groups">🅿️ Parking lot</button>
            </div>
            <p class="note" id="sWallNote">A sticky note for each student on the whiteboard page you’re on, for notice and wonder or an exit ticket. Each student types or draws on their own note only. The class sees the wall live, without names.</p>
            <div id="sWallOn" hidden>
              <label class="s-apart"><input type="checkbox" id="sWallWriting"> Students can write on their notes</label>
              <label class="s-apart"><input type="checkbox" id="sWallNames"> Show names on the whiteboard</label>
              <div class="s-list s-wall" id="sWallList"></div>
            </div>
          </div>
          <div class="s-box" data-sv="class">
            <div class="s-head"><b id="sInTitle">In the class</b></div>
            <div class="s-list" id="sInList"></div>
          </div>
        </div>
        <details class="c-more" data-sv="class" id="sMore"><summary>Class settings</summary>
        <div id="sViaBox" hidden>
          <div class="n-label">Students join through</div>
          <div class="seg small n-seg" id="sVia" role="radiogroup" aria-label="Students join through">
            <button data-net="1" role="radio">School network</button>
            <button data-net="0" role="radio">Remote mode</button>
          </div>
          <p class="note" id="sViaNote"></p>
        </div>
        <div class="n-label">Raise hand</div>
        <div class="card">
          <div class="row">
            <label for="sHandPc">Chime on the PC when a hand goes up</label>
            <input type="checkbox" class="switch" id="sHandPc" checked>
          </div>${deviceSound ? `
          <div class="row">
            <label for="sHandPad">Chime on this device too</label>
            <input type="checkbox" class="switch" id="sHandPad" checked>
          </div>` : ''}
        </div>
        <div class="n-label">Waiting to be let in</div>
        <div class="card">
          <div class="row">
            <label for="sLobbyPc">Chime on the PC when someone is waiting</label>
            <input type="checkbox" class="switch" id="sLobbyPc" checked>
          </div>${deviceSound ? `
          <div class="row">
            <label for="sLobbyPad">Chime on this device too</label>
            <input type="checkbox" class="switch" id="sLobbyPad" checked>
          </div>` : ''}
        </div>
        <p class="note">One chime when a student starts waiting (not one for each), then a reminder every minute while anyone is still waiting.</p>
        <p class="note" id="sHandRules">Students tap ✋ on their Chromebook. The PC decides when to chime, so it can’t be used to make noise.</p>
        <div class="n-label">Students can use</div>
        <div class="card" id="sTools">${STUDENT_TOOLS.map(([k, label]) => `
          <div class="row">
            <label for="sTool-${k}">${label}</label>
            <input type="checkbox" class="switch" id="sTool-${k}" data-stool="${k}" checked>
          </div>`).join('')}
        </div>
        </details>
        <div class="s-box" data-sv="wall" id="sWallsBox" hidden>
          <div class="s-head"><b>🗒️ Class walls in this board</b></div>
          <div class="s-list s-walls" id="sWallsList"></div>
          <label class="s-apart"><input type="checkbox" id="sWallsNames" checked> With students’ names</label>
          <button id="sWallsCompare" class="s-act" disabled>Compare the two ticked</button>
          <p class="note">A PDF of a wall: a picture of it, then each student’s words and drawing. Tick two walls (the start of a unit and later) to see each student’s two notes side by side. Saved on the PC (Documents › PadLink › Poll results). The lesson’s PDF report (Poll tab) has its walls too.</p>
        </div>
        <button id="sCloseBtn" class="quiet-btn danger" data-sv="class" hidden>Close the class</button>
      </section>

      <section id="tabPoll" hidden>
        <div class="pr-head prep-part" id="prHead"><button id="prBack" class="s-small" type="button">‹ Home</button><span><b>Prepared polls</b><small id="prSummary"></small></span></div>
        <p class="note prep-part" id="prEmpty" hidden>No prepared polls in this board yet. Add one to the page you’re on, or paste a list of questions: each becomes a page with its poll ready.</p>
        <button id="pToPrep" class="s-act p-to-prep" hidden>📋 Prepared polls ›</button>
        <div class="s-actions prep-part" id="pPrep" hidden>
          <button id="pPrepPage" class="s-act">＋ Add a poll to this page</button>
          <button id="pPrepPaste" class="s-act">📋 Paste questions</button>
        </div>
        <div id="pNoClass">
          <p class="note">A poll asks every student in the class at once: they answer with big buttons on their Chromebooks. Open the class first, in the Students tab.</p>
          <button id="pToStudents" class="pick-btn">Go to Students</button>
        </div>
        <div class="s-box" id="pSelfBox" hidden>
          <div class="s-head"><b id="pSelfTitle">Their own pace</b></div>
          <p class="note" id="pSelfNote"></p>
          <details class="p-who" id="pSelfWho"><summary id="pSelfSum">Each student</summary><div class="p-self" id="pSelfGrid"></div></details>
        </div>
        <div id="pSetup" hidden>
          <button id="pResume" class="s-act p-resume" hidden></button>
          <div class="s-box p-page" id="pPageBox" hidden>
            <div class="s-head"><b>📊 This page has a poll</b></div>
            <p class="p-page-q" id="pPageQ"></p>
            <button id="pPageStart" class="pick-btn">Start this page’s poll</button>
          </div>
          <div class="pe-head"><span class="pe-kind" id="pKindTag"></span><button type="button" id="pKindChange" class="s-small">Change</button><span class="pe-where" id="pEditTag" hidden></span></div>
          <div class="p-kinds" id="pKind" hidden role="radiogroup" aria-label="Answers">
            <button data-pkind="mc" role="radio">Multiple choice</button>
            <button data-pkind="multi" role="radio" title="Students pick every answer that fits: right means exactly the right ones">☑️ Pick all that fit</button>
            <button data-pkind="tf" role="radio">True / False</button>
            <button data-pkind="yn" role="radio">Yes / No</button>
            <button data-pkind="draw" role="radio">✏️ Draw</button>
            <button data-pkind="num" role="radio">🔢 Number</button>
            <button data-pkind="text" role="radio">✍️ Short answer</button>
            <button data-pkind="long" role="radio" title="A few sentences or a paragraph (up to 1,000 characters): each answer shown in full">📝 Long answer</button>
            <button data-pkind="cloud" role="radio" title="Students type a word or a few: their words make a word cloud, the most given biggest">☁️ Word cloud</button>
            <button data-pkind="fist" role="radio" title="A check for understanding: a fist (0, I don't get it yet) to five fingers (5, I could teach it)">✊ Fist to Five</button>
          </div>
          <p class="note" id="pKindNote" hidden></p>
          <div class="n-label">Question (optional)</div>
          <textarea id="pQuestion" class="p-text p-q-area" rows="1" maxlength="200" placeholder="Type the question, or leave it empty" autocomplete="off" enterkeyhint="done" aria-label="Question"></textarea>
          <div id="pAnsBox">
            <div class="n-label">Answers</div>
            <div class="p-count" id="pCountRow"><button type="button" id="pFewer" aria-label="One choice fewer">−</button><span id="pCountText">A–D</span><button type="button" id="pMoreChoices" aria-label="One more choice">+</button></div>
            <div class="p-words" id="pWords"></div>
          </div>
          <div class="n-label">Time limit</div>
          <div class="seg small n-seg" id="pTime" role="radiogroup" aria-label="Time limit">
            <button data-psecs="0" role="radio">No limit</button>
            <button data-psecs="30" role="radio">0:30</button>
            <button data-psecs="60" role="radio">1:00</button>
            <button data-psecs="120" role="radio">2:00</button>
            <button data-psecs="300" role="radio">5:00</button>
          </div>
          <div class="t-custom p-custom"><span>Or</span>
            <input id="pMin" type="number" inputmode="numeric" min="0" max="60" placeholder="min" aria-label="Time limit, minutes">
            <span>:</span>
            <input id="pSec" type="number" inputmode="numeric" min="0" max="59" placeholder="sec" aria-label="Time limit, seconds">
          </div>
          <details class="c-more" id="pMoreOpts"><summary id="pMoreSum">More options</summary>
          <div id="pRightBox">
            <div class="n-label" id="pRightLabel">Correct answer (optional)</div>
            <div class="p-kinds p-correct" id="pRight" role="radiogroup" aria-label="Correct answer"></div>
            <input id="pRightText" class="p-text" type="text" maxlength="80" autocomplete="off" enterkeyhint="done" aria-label="Correct answer">
            <p class="note p-right-note">Students don’t see it until you show it, after the results.</p>
          </div>
          <label class="s-apart" id="pBgRow"><input type="checkbox" id="pBg"> Draw on a picture of the whiteboard page</label>
          <label class="s-apart" id="pShuffleRow"><input type="checkbox" id="pShuffle"> Shuffle the answers on each Chromebook (A is still A)</label>
          <label class="s-apart" id="pShuffleDefRow"><input type="checkbox" id="pShuffleDef"> Shuffle by default, for every new poll and prepared question</label>
          <label class="s-apart"><input type="checkbox" id="pOnBoard"> Show a poll's question on the whiteboard</label>
          <p class="note">When the time runs out, the PC chimes once. The timer’s chime switch turns it off (Timer → Size and chime).</p>
          </details>
          <div class="p-preview" id="pPreview"><small>Students see</small><div id="pPreviewChoices"></div></div>
          <div class="p-go"><button id="pStart" class="pick-btn">Start now</button><button id="pSaveTo" class="pick-btn p-save" type="button">Save to this page</button></div>
          <div class="p-go-under"><span class="note" id="pGoNote"></span><button id="pEditCancel" class="s-small" type="button" hidden>Cancel</button></div>
          <details class="c-more" id="pHow"><summary>How students answer</summary>
          <p class="note">Type the question here, put it on your whiteboard, or ask it aloud. Students tap an answer (or type a number or a few words), then <b>Lock it in</b>. They can change it until the poll closes, and their screen never shows which answer they chose, so a neighbour can’t copy it.</p>
          <p class="note" id="pPrepNote">To prepare polls ahead, with the question and answers: the whiteboard's 📊 Poll for this page or 📋 Paste questions (in Pages → Poll).</p>
          </details>
        </div>
        <div id="pLive" hidden>
          <div class="p-top"><span class="p-state" id="pState"></span><span class="p-clock" id="pClock"></span></div>
          <p class="p-live-q" id="pLiveQ" hidden></p>
          <div class="p-count" id="pCount"></div>
          <div class="p-sub" id="pSub"></div>
          <div class="s-box p-spotbox" id="pSpotBox" hidden>
            <p class="note" id="pSpotNote"></p>
            <label class="s-apart"><input type="checkbox" id="pSpotNames"> Show who wrote them</label>
            <div class="s-actions"><button id="pSpotShow" class="s-act" disabled>Show big</button><button id="pSpotStop" class="s-act s-make" hidden>Stop showing</button></div>
          </div>
          <div class="p-bars" id="pBars"></div>
          <div class="s-box p-drawbox" id="pDrawBox" hidden>
            <p class="note" id="pDrawNote"></p>
            <div class="p-drawgrid" id="pDrawGrid"></div>
            <label class="s-apart" id="pDrawNameRow"><input type="checkbox" id="pDrawNames"> Show names</label>
            <div class="s-actions"><button id="pDrawSide" class="s-act" disabled>Show side by side</button><button id="pDrawAll" class="s-act">Show all</button></div>
            <button id="pDrawStop" class="s-act s-make" hidden>Stop showing</button>
          </div>
          <p class="note" id="pNote"></p>
          <label class="p-scroll" id="pScroll" hidden><span class="p-scroll-head">Scroll the whiteboard</span><span class="p-scroll-row"><small>Top</small><input type="range" min="0" max="1000" value="0" step="1" aria-label="How far down the whiteboard's results are"><small>Bottom</small></span></label>
          <div class="s-actions" id="pOpenActs">
            <button id="pMore" class="s-act">+0:30</button>
            <button id="pClose" class="s-act on">Close the poll</button>
          </div>
          <button id="pOnBoardLive" class="s-act p-onboard" hidden></button>
          <div id="pCorrectBox">
            <div class="n-label" id="pCorrectLabel">Correct answer (optional)</div>
            <div class="p-kinds" id="pCorrect" role="radiogroup" aria-label="Correct answer"></div>
          </div>
          <div class="s-actions" id="pDoneActs">
            <button id="pReopen" class="s-act" title="Open the poll again for 30 more seconds (tap again for more): students can still answer">+0:30 more time</button>
            <button id="pShow" class="s-act">Show results</button>
            <button id="pReveal" class="s-act" hidden>Show the correct answer</button>
            <button id="pNew" class="s-act s-finish">✓ Finish the poll</button>
          </div>
          <details class="p-who" id="pWhoBox">
            <summary id="pWhoSum">Who chose what</summary>
            <div id="pWho"></div>
          </details>
        </div>
        <div class="s-box p-hist" id="pHistBox" hidden>
          <div class="s-head"><b id="pHistTitle">Lesson so far</b></div>
          <div class="p-cards" id="pLessonCards"></div>
          <div id="pHist"></div>
          <p class="p-again" id="pAgain" hidden></p>
          <details class="p-who" id="pEachBox">
            <summary id="pEachSum">Each student</summary>
            <div id="pEach"></div>
          </details>
          <div class="s-actions">
            <button id="pLessonShow" class="s-act">Show the class</button>
            <label class="s-apart p-answers-row" id="pAnswersRow"><input type="checkbox" id="pLessonAnswers"> Show correct answers</label>
          </div>
          <label class="p-scroll" id="pLessonScroll" hidden><span class="p-scroll-head">Scroll the whiteboard</span><span class="p-scroll-row"><small>Top</small><input type="range" min="0" max="1000" value="0" step="1" aria-label="How far down the whiteboard's results are"><small>Bottom</small></span></label>
          <p class="note" id="pLessonNote">Show the class puts every closed poll's bars on the whiteboard, without names. The correct answers stay hidden until you tick Show correct answers.</p>
          <details class="c-more" id="pSave"><summary>Reports (PDF or spreadsheet)</summary>
          <label class="s-apart"><input type="checkbox" id="pNames" checked> With students’ names</label>
          <div class="s-actions">
            <button id="pReport" class="s-act on">PDF report</button>
            <button id="pExport" class="s-act">Export as CSV</button>
          </div>
          <p class="note"><b>PDF report</b>: a printable summary of every poll (bars, percent correct, what to reteach, each student's answers and score), and the lesson's class walls. <b>CSV</b>: the same answers as a spreadsheet. Both are saved on the PC (Documents › PadLink › Poll results). Polls are deleted when you close the class.</p>
          </details>
        </div>
        <div class="s-box p-board prep-part" id="pBoardBox" hidden>
          <details class="p-board-fold" id="pBoardFold" open>
            <summary class="s-head"><b id="pBoardTitle">Polls in this board</b></summary>
            <div id="pBoardList"></div>
            <p class="note">Tap a poll to go to its page on the whiteboard. Start asks it now; Edit changes it on the whiteboard.</p>
          </details>
          <div class="p-kept" id="pKept" hidden>
            <div class="n-label" id="pKeptTitle">Kept for this class</div>
            <p class="note" id="pKeptNote"></p>
            <div class="s-actions">
              <button id="pKeptReport" class="s-act">PDF report of every day</button>
              <button id="pKeptClear" class="s-act">Clear…</button>
            </div>
          </div>
        </div>
      </section>`;

  // The Students tab's own look (the rest of the panel uses the pad's and the whiteboard's shared styles).
  const STUDENT_CSS = `
    #tabStudents .s-select { width: 100%; min-height: 44px; margin: 4px 0 12px; padding: 0 12px; border: 1px solid rgba(29,36,51,.15); border-radius: 12px; background: #fff; font: inherit; color: inherit; }
    #tabStudents .s-info { margin: 2px 0 10px; font-weight: 600; }
    #tabStudents .s-actions, #tabPoll .s-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px; }
    #tabStudents .s-act, #tabPoll .s-act { min-height: 46px; padding: 0 10px; border: 0; border-radius: 12px; background: #eef3ff; color: #1e4fc2; font: inherit; font-weight: 700; cursor: pointer; }
    #tabStudents .s-act:hover, #tabPoll .s-act:hover { background: #e2eaff; }
    #tabStudents .s-act.on, #tabPoll .s-act.on { background: #2f6bff; color: #fff; }
    #tabStudents .s-box { margin-bottom: 12px; padding: 10px 12px; border-radius: 14px; background: rgba(29,36,51,.04); }
    #tabStudents .s-box.warn { background: #fff4e5; }
    #tabStudents .s-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 34px; }
    #tabStudents .s-list { display: flex; flex-direction: column; gap: 2px; margin-top: 6px; }
    #tabStudents .s-person { display: flex; align-items: center; gap: 8px; min-height: 40px; }
    #tabStudents .s-person .s-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #tabStudents .s-dot { flex: none; width: 9px; height: 9px; border-radius: 50%; background: #16a34a; }
    #tabStudents .s-dot.away { background: #a8b0c0; }
    #tabStudents .s-link { display: flex; justify-content: center; margin: -6px 0 10px; }
    #tabStudents .s-link-btn { padding: 4px 8px; border: 0; border-radius: 8px; background: none; color: #5b6478; font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; }
    #tabStudents .s-link-btn:hover { background: rgba(29,36,51,.06); color: #1e4fc2; }
    #tabStudents .s-link-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #5b6478; font-size: 13.5px; }
    #tabStudents .s-link-changed { margin: -6px 0 12px; padding: 8px 10px; border-radius: 10px; background: #fff4e5; color: #8a4b00; }
    #tabStudents .s-via { flex: none; padding: 2px 8px; border-radius: 999px; background: #eef3ff; color: #1e4fc2; font-size: 12px; font-weight: 700; }
    #tabStudents .s-small { min-height: 34px; padding: 0 12px; border: 0; border-radius: 10px; background: rgba(29,36,51,.07); color: inherit; font: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer; white-space: nowrap; }
    #tabStudents .s-small:hover { background: rgba(29,36,51,.12); }
    #tabStudents .s-small.primary { background: #2f6bff; color: #fff; }
    #tabStudents .s-small.primary:hover { background: #2559e0; }
    #tabStudents .s-small.danger { background: none; color: #b42318; font-weight: 600; }
    #tabStudents .s-small.danger:hover { background: #fdecec; }
    #tabStudents .s-away > summary { cursor: pointer; list-style: none; }
    #tabStudents .s-away > summary::-webkit-details-marker { display: none; }
    #tabStudents .s-away > summary::after { content: '▾'; margin-left: auto; color: #5b6478; transition: transform .15s; }
    #tabStudents .s-away:not([open]) > summary::after { transform: rotate(-90deg); }
    #tabStudents .s-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    #tabStudents .s-chips span { padding: 5px 10px; border-radius: 999px; background: rgba(29,36,51,.06); color: #3a4256; font-size: 13.5px; font-weight: 600; }
    #tabStudents .s-empty { color: #5b6478; font-size: 13.5px; padding: 4px 0; }
    #tabStudents .s-wall .s-person { align-items: flex-start; padding: 4px 0; }
    #tabStudents .s-wall .s-words { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    #tabStudents .s-wall .s-words b { font-size: 14px; }
    #tabStudents .s-wall .s-words span { color: #5b6478; font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #tabStudents .s-wall .s-person.hid .s-words span { font-style: italic; }
    #tabStudents .s-walls .s-person input { flex: none; width: 20px; height: 20px; }
    #tabStudents .s-wall-make { flex-wrap: wrap; }
    #tabStudents .s-wall-make .s-act { flex: 1 1 140px; }
    #tabStudents #sCloseBtn { margin-top: 14px; }
    /* One screen at a time: Students (the class), Pages and pace, Teams, Class wall (data-sv: the screens a part is on) */
    #tabStudents .sv-off { display: none !important; }
    #tabStudents .s-need { margin: 0 0 14px; padding: 12px 14px; border-radius: 12px; background: #eef3ff; color: #1e4fc2; font-weight: 600; line-height: 1.4; }
    #tabStudents .s-need[hidden] { display: none; }
    #tabStudents .s-range .n-seg { display: flex; margin: 6px 0 8px; }
    #tabStudents .s-range .n-seg button { flex: 1; }
    #tabStudents .s-range-form { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 0 0 6px; }
    #tabStudents .s-range-form[hidden] { display: none; }
    #tabStudents .s-range-form label { display: flex; align-items: center; gap: 8px; font-weight: 700; }
    #tabStudents .s-range-form input { width: 76px; min-height: 44px; padding: 0 8px; border: 1px solid rgba(29,36,51,.15); border-radius: 12px; background: #fff; font: inherit; font-size: 17px; text-align: center; box-sizing: border-box; }
    #tabStudents .s-range-form .s-small { min-height: 44px; }
    #tabStudents #sPace { margin-bottom: 6px; }
    #tabStudents .s-box.hand { background: #fff3e6; }
    .n-table { display: flex; flex-direction: column; gap: 6px; }
    .n-head, .n-row { display: grid; grid-template-columns: minmax(0, 1fr) 52px 52px 36px; gap: 6px; align-items: center; }
    .n-head span { padding: 0 4px; color: #5b6478; font-size: 12.5px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
    .n-row input { width: 100%; min-width: 0; height: 40px; padding: 0 10px; border: 1px solid rgba(29,36,51,.15); border-radius: 10px; background: #fff; font: inherit; color: inherit; box-sizing: border-box; }
    .n-row .n-tm, .n-row .n-st { padding: 0 4px; text-align: center; }
    .n-row input:focus { outline: none; border-color: #2f6bff; box-shadow: 0 0 0 3px rgba(47,107,255,.15); }
    .n-row.bad input { border-color: #b42318; background: #fff6f5; }
    .n-del { width: 36px; height: 36px; border: 0; border-radius: 10px; background: none; color: #8a93a6; font: inherit; font-size: 15px; cursor: pointer; }
    .n-del:hover { background: #fdecec; color: #b42318; }
    .n-add { align-self: flex-start; min-height: 40px; padding: 0 14px; border: 0; border-radius: 10px; background: #eef3ff; color: #1e4fc2; font: inherit; font-weight: 700; cursor: pointer; }
    #nCount.bad { color: #b42318; font-weight: 600; }
    #tabStudents .s-how button { padding: 0 6px; }
    #tabStudents .s-how button.unavail { opacity: .4; }
    #tabStudents .s-apart { display: flex; align-items: center; gap: 8px; margin: 2px 0 10px; font-size: 14.5px; }
    #tabStudents .s-apart[hidden] { display: none; }
    #tabStudents .s-make { width: 100%; }
    #tabStudents .s-pace-acts { display: flex; gap: 8px; margin-top: 8px; }
    #tabStudents .s-compare { display: flex; align-items: center; justify-content: space-between; gap: 10px; background: #eef3ff; color: #1e4fc2; font-weight: 600; font-size: 14px; }
    #tabStudents .s-pace-acts .s-act { flex: 1; }
    #tabStudents .s-eyes { background: #fff4e5; color: #8a4b00; }
    #tabStudents .s-eyes:hover { background: #ffe8c7; }
    #tabStudents .s-eyes.on { background: #e8590c; color: #fff; }
    #tabStudents .s-draw.on { background: #157f3c; }
    #tabStudents .s-draw[hidden], #tabStudents [hidden] { display: none; }
    #tabStudents .s-teams { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; margin: 6px 0 8px; }
    #tabStudents .s-team { padding: 8px; border-radius: 12px; background: #fff; box-shadow: 0 0 0 1px rgba(29,36,51,.08); }
    #tabStudents .s-team-head { display: flex; align-items: center; justify-content: space-between; gap: 4px; margin-bottom: 4px; font-weight: 700; font-size: 14px; }
    #tabStudents .s-team-head button { min-height: 28px; padding: 0 8px; border: 0; border-radius: 8px; background: rgba(29,36,51,.07); color: inherit; font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; }
    #tabStudents .s-team-head .s-here { background: #2f6bff; color: #fff; }
    #tabStudents .s-member { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 30px; padding: 0 6px; border: 0; border-radius: 8px; background: none; color: inherit; font: inherit; font-size: 13.5px; text-align: left; cursor: pointer; }
    #tabStudents .s-member:hover { background: rgba(29,36,51,.05); }
    #tabStudents .s-member.picked { background: #2f6bff; color: #fff; }
    #tabStudents .s-member .s-seat { flex: none; width: 20px; height: 20px; border-radius: 6px; background: rgba(29,36,51,.08); font-size: 12px; font-weight: 700; line-height: 20px; text-align: center; }
    #tabStudents .s-member.picked .s-seat { background: rgba(255,255,255,.25); }
    #tabStudents .s-member.away { opacity: .55; }
    #tabStudents .s-member .s-nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #tabStudents .s-hand { display: flex; align-items: flex-start; gap: 8px; padding: 6px 0; }
    #tabStudents .s-hand + .s-hand { border-top: 1px solid rgba(29,36,51,.08); }
    #tabStudents .s-hand .s-who { flex: 1; min-width: 0; }
    #tabStudents .s-hand .s-name { display: block; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #tabStudents .s-hand .s-note { display: block; margin-top: 2px; font-size: 14px; overflow-wrap: anywhere; }
    #tabStudents .s-hand .s-meta { display: block; margin-top: 2px; color: #5b6478; font-size: 12.5px; }
    #tabStudents .s-hand .s-meta.busy { color: #b45309; font-weight: 600; }
    #tabStudents .s-hand-off { min-height: 34px; padding: 0 8px; border: 0; border-radius: 10px; background: none; font: inherit; font-size: 16px; cursor: pointer; }
    #tabStudents .s-hand-off.off { opacity: .35; text-decoration: line-through; }
    #tabPoll .p-kinds { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 4px; }
    #tabPoll .p-kinds button { min-height: 44px; padding: 0 6px; border: 0; border-radius: 12px; background: rgba(29,36,51,.06); color: inherit; font: inherit; font-weight: 700; cursor: pointer; }
    #tabPoll #pKind button { grid-column: span 2; }
    #tabPoll .p-count { display: flex; align-items: center; gap: 8px; margin: 4px 0 6px; }
    #tabPoll .p-count[hidden] { display: none; }
    #tabPoll .p-count button { width: 44px; height: 40px; border: 0; border-radius: 12px; background: rgba(29,36,51,.06); color: inherit; font: inherit; font-size: 20px; font-weight: 700; cursor: pointer; }
    #tabPoll .p-count button:disabled { opacity: .35; cursor: default; }
    #tabPoll .p-text { display: block; width: 100%; height: 44px; margin: 2px 0 10px; padding: 0 12px; border: 1px solid rgba(29,36,51,.15); border-radius: 12px; background: #fff; font: inherit; color: inherit; box-sizing: border-box; }
    #tabPoll .p-q-area { height: auto; min-height: 44px; padding: 10px 12px; line-height: 1.35; resize: none; overflow: hidden; }
    #tabPoll .p-live-q { margin: 4px 0 2px; font-size: 17px; font-weight: 600; line-height: 1.35; white-space: pre-wrap; overflow-wrap: anywhere; }
    #tabPoll .p-text:focus { outline: none; border-color: #2f6bff; box-shadow: 0 0 0 3px rgba(47,107,255,.15); }
    #tabPoll .p-right-note { margin: 0 0 10px; font-size: 13px; }
    #tabPoll .s-actions .s-finish { grid-column: 1 / -1; background: #2f6bff; color: #fff; }
    #tabPoll .s-actions .s-finish:hover { background: #2559e0; }
    #tabPoll .p-count span { min-width: 64px; text-align: center; font-weight: 700; }
    #tabPoll .p-bar.hid b, #tabPoll .p-bar.hid .p-num { opacity: 0.45; }
    #tabPoll .p-bar.hid b { text-decoration: line-through; }
    #tabPoll .p-bars.typed .p-bar { grid-template-columns: minmax(28px, 40%) 1fr 74px auto; }
    #tabPoll .p-bars.typed .p-bar b { font-size: 15px; overflow-wrap: anywhere; }
    #tabPoll .p-bars.long { max-height: 50vh; overflow-y: auto; }
    #tabPoll .p-bars.long .p-bar { grid-template-columns: 1fr auto; align-items: start; padding: 8px 10px; border-radius: 12px; background: rgba(29, 36, 51, 0.04); }
    #tabPoll .p-bars.long .p-bar b { font-size: 15px; font-weight: 500; line-height: 1.4; white-space: pre-wrap; }
    #tabPoll .p-bars.long .p-track, #tabPoll .p-bars.long .p-num { display: none; }
    #tabPoll .p-hide { min-height: 30px; padding: 0 10px; border: 0; border-radius: 9px; background: #eef1f7; color: #1d2433; font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; }
    #tabPoll .p-hide.on { background: #fff4e5; color: #8a4b00; }
    #tabPoll .p-reveal { width: 100%; min-height: 40px; border: 1px dashed rgba(29, 36, 51, 0.25); border-radius: 12px; background: transparent; color: #1d2433; font: inherit; font-weight: 700; cursor: pointer; }
    #tabPoll .p-drawgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 8px; margin: 6px 0 8px; }
    #tabPoll .p-draw { position: relative; display: flex; flex-direction: column; gap: 3px; padding: 4px; border: 0; border-radius: 10px; background: #fff; box-shadow: 0 0 0 1px rgba(29,36,51,.12); font: inherit; font-size: 12.5px; font-weight: 600; color: #5b6478; cursor: pointer; }
    #tabPoll .p-draw canvas { width: 100%; height: auto; border-radius: 6px; }
    #tabPoll .p-draw.on { box-shadow: 0 0 0 3px #2f6bff; background: #fff; color: #5b6478; }
    #tabPoll .p-draw { height: auto; min-width: 0; } /* (the whiteboard sizes every button 44 px tall) */
    #tabPoll .p-draw.on::before { content: attr(data-letter); position: absolute; top: 8px; left: 8px; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 7px; background: #2f6bff; color: #fff; font-weight: 800; }
    #tabPoll .p-kinds button.on { background: #2f6bff; color: #fff; }
    #tabPoll .p-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 34px; }
    #tabPoll .p-state { font-weight: 700; }
    #tabPoll .p-state.open::before { content: ''; display: inline-block; width: 9px; height: 9px; margin-right: 8px; border-radius: 50%; background: #16a34a; vertical-align: 1px; }
    #tabPoll .p-clock { font-size: 22px; font-weight: 700; font-variant-numeric: tabular-nums; }
    #tabPoll .p-clock.soon { color: #b45309; }
    #tabPoll .p-count { margin-top: 6px; font-size: 26px; font-weight: 800; }
    #tabPoll .p-sub { color: #5b6478; font-size: 14px; margin-bottom: 10px; }
    #tabPoll .p-bars { display: flex; flex-direction: column; gap: 8px; margin: 6px 0 10px; }
    #tabPoll .p-bar { display: grid; grid-template-columns: minmax(28px, auto) 1fr 74px; align-items: center; gap: 10px; }
    #tabPoll .p-bar b { font-size: 17px; }
    #tabPoll .p-board-fold > summary { cursor: pointer; list-style: none; display: flex; align-items: center; gap: 8px; }
    #tabPoll .p-board-fold > summary::-webkit-details-marker { display: none; }
    #tabPoll .p-board-fold > summary::after { content: '▾'; margin-left: auto; color: #5b6478; transition: transform .15s; }
    #tabPoll .p-board-fold:not([open]) > summary::after { transform: rotate(-90deg); }
    #tabPoll .p-bar.worded { grid-template-columns: 1fr 74px; row-gap: 4px; }
    #tabPoll .p-bar.worded b { grid-column: 1 / -1; font-size: 15px; line-height: 1.3; overflow-wrap: anywhere; }
    #tabPoll .p-track { height: 24px; border-radius: 8px; background: rgba(29,36,51,.07); overflow: hidden; }
    #tabPoll .p-fill { height: 100%; border-radius: 8px; background: #2f6bff; transition: width .3s; }
    #tabPoll .p-num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
    #tabPoll .p-num small { color: #5b6478; font-weight: 500; }
    #tabPoll .p-who { margin-top: 6px; padding: 8px 12px; border-radius: 14px; background: rgba(29,36,51,.04); }
    #tabPoll .p-who summary { min-height: 30px; font-weight: 700; cursor: pointer; }
    #tabPoll .p-self-row { display: grid; grid-template-columns: minmax(0, 1fr) 44px 92px 44px; align-items: center; gap: 8px; min-height: 34px; font-size: 14px; }
    #tabPoll .p-self-row.head { min-height: 26px; font-size: 12.5px; font-weight: 600; color: #5b6478; }
    #tabPoll .p-self-row.away { color: #a0a8b8; }
    #tabPoll .p-self-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #tabPoll .p-self-flag { margin-left: 6px; padding: 1px 6px; border-radius: 6px; background: #fff4e5; color: #8a4b00; font-size: 11.5px; font-style: normal; font-weight: 700; }
    #tabPoll .p-self-bar { display: flex; align-items: center; gap: 6px; }
    #tabPoll .p-self-bar i { display: block; flex: 1; height: 8px; border-radius: 4px; background: linear-gradient(#2f6bff, #2f6bff) left / var(--w, 0) 100% no-repeat, #e6e9f0; }
    #tabPoll .p-self-bar small { font-size: 12px; color: #5b6478; }
    #tabPoll [hidden] { display: none; }
    #tabPoll .p-group { margin: 6px 0; font-size: 14px; }
    #tabPoll .p-group b { display: block; }
    #tabPoll .p-group span { color: #3a4256; }
    #tabPoll .p-bar.right b { color: #2b8a3e; }
    #tabPoll .p-bar.right .p-fill { background: #2f9e44; }
    #tabPoll .p-kinds.p-correct button.on { background: #2f9e44; }
    #tabPoll .s-box { margin: 14px 0 12px; padding: 10px 12px; border-radius: 14px; background: rgba(29,36,51,.04); }
    #tabPoll .s-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 34px; }
    #tabPoll .s-apart { display: flex; align-items: center; gap: 8px; margin: 8px 0 10px; font-size: 14.5px; }
    #tabPoll .s-make { width: 100%; }
    #tabPoll .p-resume { display: block; width: 100%; margin: 0 0 12px; padding: 10px 14px; text-align: left; background: #1e4fc2; color: #fff; }
    #tabPoll .p-resume[hidden] { display: none; }
    #tabPoll .p-asked { flex: none; padding: 2px 8px; border-radius: 99px; background: #eef1f7; color: #4b5568; font-size: 12px; font-weight: 700; }
    #tabPoll .p-kept { margin-top: 10px; padding-top: 10px; border-top: 1px solid rgba(29,36,51,.1); }
    #tabPoll #pKeptClear.sure { background: #fdecec; color: #c92a2a; }
    #tabPoll .p-hrow { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 5px 0; font-size: 14px; }
    #tabPoll .p-hrow > span:first-child { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    #tabPoll .p-hshow { flex: none; min-height: 30px; padding: 0 10px; border: 0; border-radius: 9px; background: #eef1f7; color: #1d2433; font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; }
    #tabPoll .p-hshow.on { background: #2f6bff; color: #fff; }
    #tabPoll .p-pick { min-width: 40px; min-height: 30px; padding: 0 10px; border: 0; border-radius: 9px; background: #eef1f7; color: #1d2433; font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; white-space: nowrap; }
    #tabPoll .p-pick.on { background: #2f6bff; color: #fff; }
    /* (typed and closed: the answer on its own line, then its bar, Hide and Pick) */
    #tabPoll .p-bars.typed .p-bar:has(.p-pick) { grid-template-columns: 1fr auto auto auto; row-gap: 6px; padding: 10px 0; border-top: 1px solid rgba(29,36,51,.1); }
    #tabPoll .p-bars.typed:has(.p-pick) { gap: 0; }
    #tabPoll .p-bars.typed .p-bar:has(.p-pick) .p-num { min-width: 64px; }
    #tabPoll .p-bars.long .p-bar:has(.p-pick) { padding: 10px 0; border-radius: 0; background: transparent; }
    #tabPoll .p-bars.typed .p-bar:has(.p-pick) > b { grid-column: 1 / -1; }
    #tabPoll .p-bars.long .p-bar:has(.p-pick) { grid-template-columns: 1fr auto auto; }
    #tabPoll .p-bars.long .p-bar:has(.p-pick) > b { grid-column: 1 / -1; }
    #tabPoll .p-bars.long .p-bar:has(.p-pick) .p-hide { grid-column: 2; }
    #tabPoll .p-bars.long .p-bar:has(.p-pick) .p-pick { grid-column: 3; }
    #tabPoll .p-scroll { display: block; margin: 4px 0 12px; padding: 10px 12px 8px; border-radius: 12px; background: rgba(29,36,51,.04); }
    #tabPoll .p-scroll[hidden] { display: none; }
    #tabPoll .p-scroll-head { display: block; margin-bottom: 2px; color: #5b6478; font-size: 12.5px; font-weight: 700; letter-spacing: .02em; }
    #tabPoll .p-scroll-row { display: flex; align-items: center; gap: 10px; }
    #tabPoll .p-scroll-row small { flex: none; color: #5b6478; font-size: 12.5px; font-weight: 600; }
    #tabPoll .p-scroll input[type=range] { flex: 1; min-width: 0; height: 36px; margin: 0; accent-color: #2f6bff; touch-action: pan-y; }
    #tabPoll .p-hrow + .p-hrow { border-top: 1px solid rgba(29,36,51,.08); }
    #tabPoll .p-hrow span:last-child { color: #5b6478; text-align: right; }
    #tabPoll .p-page { background: #eef3ff; }
    #tabPoll .p-cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 4px 0 8px; }
    #tabPoll .p-card { padding: 8px 6px; border-radius: 10px; background: #fff; text-align: center; font-size: 12.5px; color: #5b6478; }
    #tabPoll .p-card b { display: block; font-size: 19px; color: #1d2433; }
    #tabPoll .p-card.ok b { color: #2b8a3e; }
    #tabPoll .p-hrow .p-flag { font-weight: 600; }
    #tabPoll .p-hname { cursor: pointer; font-weight: 600; }
    #tabPoll .p-past { margin: 2px 0 10px; padding: 10px 12px; border-radius: 12px; background: rgba(29,36,51,.04); display: flex; flex-direction: column; gap: 6px; }
    #tabPoll .p-past-q { margin: 0 0 4px; font-size: 15px; font-weight: 700; line-height: 1.35; overflow-wrap: anywhere; }
    #tabPoll .p-past-row { display: grid; grid-template-columns: 1fr 34px; row-gap: 3px; column-gap: 8px; align-items: center; font-size: 14px; }
    #tabPoll .p-past-row b { grid-column: 1 / -1; font-weight: 600; overflow-wrap: anywhere; line-height: 1.3; }
    #tabPoll .p-past-row.right b { color: #2b8a3e; }
    #tabPoll .p-past-row .p-num { text-align: right; font-weight: 700; }
    #tabPoll .p-past-who { margin: -2px 0 2px; color: #5b6478; font-size: 13px; }
    #tabPoll .p-flag.reteach { color: #b45309; }
    #tabPoll .p-flag.gotit { color: #2b8a3e; }
    #tabPoll .p-again { margin: 8px 0 4px; padding: 8px 10px; border-radius: 10px; background: #fff4e5; font-size: 13.5px; }
    #tabPoll .p-answers-row { justify-content: center; margin: 0; }
    #tabPoll .p-each { display: flex; justify-content: space-between; padding: 3px 0; font-size: 14px; }
    #tabPoll .p-each + .p-each { border-top: 1px solid rgba(29,36,51,.06); }
    #tabPoll .p-each.low span:last-child { color: #b45309; font-weight: 600; }
    #tabPoll .p-brow { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 4px; border: 0; border-bottom: 1px solid rgba(29,36,51,.08); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    #tabPoll .p-brow:last-child { border-bottom: 0; }
    #tabPoll .p-brow:hover { background: rgba(29,36,51,.04); }
    #tabPoll .p-brow .p-pg { flex: none; width: 52px; color: #5b6478; font-size: 13px; }
    #tabPoll .p-brow .p-bq { flex: 1; min-width: 0; font-size: 14px; }
    #tabPoll .p-brow .p-bq small { display: block; color: #5b6478; font-size: 12.5px; }
    #tabPoll .p-brow .p-bq small.warn { color: #b45309; }
    #tabPoll .p-brow .p-res { flex: none; font-size: 13px; font-weight: 600; color: #5b6478; }
    #tabPoll .p-brow .p-res.ok { color: #2b8a3e; }
    #tabPoll .p-brow .p-start { flex: none; min-height: 32px; padding: 0 12px; border: 0; border-radius: 10px; background: #2f6bff; color: #fff; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
    #tabPoll .p-page .pick-btn { margin: 8px 0 4px; }
    #tabPoll .p-page-q { margin: 2px 0 0; font-size: 16px; line-height: 1.35; overflow-wrap: anywhere; }
    #tabPoll .p-qtext { margin: 4px 0 2px; font-size: 16px; font-weight: 600; }
    .c-more { margin: 16px 0 8px; padding: 6px 12px; border-radius: 14px; background: rgba(29,36,51,.04); }
    .c-more > summary { display: flex; align-items: center; gap: 8px; min-height: 38px; font-weight: 700; cursor: pointer; list-style: none; }
    .c-more > summary::-webkit-details-marker { display: none; }
    .c-more > summary::after { content: ''; width: 8px; height: 8px; margin: -4px 4px 0 auto; border: solid currentColor; border-width: 0 2px 2px 0; transform: rotate(45deg); opacity: .5; transition: transform .15s; }
    .c-more[open] > summary::after { transform: rotate(-135deg); margin-top: 4px; }
    .c-more[open] { padding-bottom: 10px; }
    .c-more > .n-label:first-of-type { margin-top: 4px; }
    .c-more .card { background: #fff; }
    /* Close the poll (or Finish) stays in reach while the bars or drawings scroll */
    #tabPoll .p-onboard { width: 100%; margin: 0 0 12px; }
    #tabPoll #pOpenActs, #tabPoll #pDoneActs { position: sticky; bottom: 0; z-index: 2; margin: 0 -4px 12px; padding: 8px 4px; background: var(--panel, var(--bar, #fff)); box-shadow: 0 -10px 12px -10px rgba(29,36,51,.25); }
    /* Setup: what's set once (class lists, joining, students' tools, sounds, polls, the picker), out of the way of class */
    .c-setup { flex: none; display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 14px; border: 0; border-radius: 999px; background: #f1f3f8; color: #1d2433; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }
    .c-setup svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; }
    .c-setup:hover { background: #e7ebf3; }
    #tabSetup .su-wrap { display: grid; grid-template-columns: 210px minmax(0, 1fr); gap: 20px; align-items: start; }
    #tabSetup .su-nav { display: flex; flex-direction: column; gap: 6px; position: sticky; top: 0; }
    #tabSetup .su-nav button { min-height: 44px; padding: 0 14px; border: 1px solid #dde2ec; border-radius: 12px; background: #fff; color: #1d2433; font: inherit; font-weight: 600; text-align: left; cursor: pointer; }
    #tabSetup .su-nav button.on { background: #2f6bff; border-color: #2f6bff; color: #fff; }
    #tabSetup .su-sec { padding: 18px 20px; border: 1px solid #dde2ec; border-radius: 18px; background: #fff; }
    #tabSetup .su-sec h3 { margin: 0 0 6px; font-size: 18px; font-weight: 800; }
    #tabSetup .su-sec > details > summary { display: none; }
    #tabSetup .su-lists { display: flex; flex-direction: column; gap: 6px; margin: 10px 0; }
    #tabSetup .su-list { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 6px 8px 6px 14px; border-radius: 12px; background: rgba(29,36,51,.04); }
    #tabSetup .su-list > span { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    #tabSetup .su-list b { font-size: 15px; }
    #tabSetup .su-list small { color: #5b6478; font-size: 12.5px; }
    #tabSetup .su-list button, #tabSetup .su-add { min-height: 40px; padding: 0 14px; border: 0; border-radius: 10px; background: #fff; box-shadow: inset 0 0 0 1px rgba(29,36,51,.15); color: #1d2433; font: inherit; font-weight: 700; cursor: pointer; }
    #tabSetup .su-add { background: #eef3ff; box-shadow: none; color: #1e4fc2; }
    #tabSetup .su-list .su-move { background: none; box-shadow: none; color: #5b6478; font-weight: 600; font-size: 13px; }
    /* Pick at random: what to pick from, and a number range */
    #tabNames .n-source { display: flex; margin: 0 0 12px; }
    #tabNames .n-source button { flex: 1; }
    #tabNames .n-numbers { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 0 0 12px; }
    #tabNames .n-numbers label { display: flex; align-items: center; gap: 8px; font-weight: 700; }
    #tabNames .n-numbers input { width: 90px; min-height: 44px; padding: 0 10px; border: 1px solid rgba(29,36,51,.15); border-radius: 12px; font: inherit; font-size: 18px; text-align: center; }
    #tabNames .n-numbers button { min-height: 44px; padding: 0 16px; border: 0; border-radius: 12px; background: #2f6bff; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
    #tabNames .n-numbers .note { flex-basis: 100%; margin: 0; }
    #nEditor.is-list .n-head span:nth-child(2), #nEditor.is-list .n-head span:nth-child(3), #nEditor.is-list .n-seats, #nEditor.is-list .n-teamnote, #nEditor.is-list .n-row .n-tm, #nEditor.is-list .n-row .n-st { display: none; }
    #nEditor.is-list .n-head, #nEditor.is-list .n-row { grid-template-columns: minmax(0, 1fr) 36px; }
    #tabSetup .su-pc { margin-top: 14px; }
    @media (max-width: 720px) { #tabSetup .su-wrap { grid-template-columns: 1fr; } #tabSetup .su-nav { position: static; flex-direction: row; flex-wrap: wrap; } }
    /* The panel's head (in place of the tabs): back, the class, where you are */
    .c-head { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; }
    .c-back { flex: none; display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 1px solid rgba(29,36,51,.12); border-radius: 12px; background: #fff; cursor: pointer; }
    .c-head > .c-back, .c-head > .c-setup { flex: none !important; justify-content: center; } /* (the iPad's old tab row rule made them stretch) */
    .c-back svg { width: 22px; height: 22px; fill: none; stroke: #1d2433; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
    .c-back:hover { background: #f3f6ff; }
    .c-title { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .c-title small { color: #5b6478; font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .c-title b { font-size: 21px; font-weight: 800; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    /* Home: big cards to start something, and the Right now bar above every screen */
    /* Right now: a band of its own under the head, across the panel */
    .c-now { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: -8px -16px 18px; padding: 12px 16px; background: #f8f9fc; border-bottom: 1px solid #e3e7ef; }
    .c-now::before { content: 'RIGHT NOW'; margin-right: 4px; color: #5b6478; font-size: 12px; font-weight: 800; letter-spacing: .05em; }
    /* Home: white cards on a light gray ground */
    .c-on-home { background: #eef1f7; border-bottom-left-radius: inherit; border-bottom-right-radius: inherit; }
    .class-body.c-on-home { border-radius: 0 0 22px 22px; } /* (the PC's panel: its rounded corners) */
    .c-on-home .c-now { background: #f8f9fc; }
    .c-now:empty { display: none; }
    [data-ctab].news::after { content: ''; display: inline-block; width: 7px; height: 7px; margin-left: 5px; border-radius: 50%; background: #e8590c; vertical-align: 2px; }
    .c-now button { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px; border: 0; border-radius: 999px; background: #e7f6ec; color: #11633a; font: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .c-now button.off { background: rgba(29,36,51,.07); color: #3a4256; }
    .c-now button.wait { background: #fff1e6; color: #9a3c00; }
    .c-now button.hand { background: #fff4d6; color: #7a5200; }
    .c-now button.poll { background: #e8efff; color: #1e4fc2; }
    .c-now button.time { background: #f1f3f8; color: #1d2433; font-variant-numeric: tabular-nums; }
    .c-now button.time.done { background: #fdecec; color: #b42318; }
    .c-now button.eyes { background: #1d2433; color: #fff; }
    #tabHome .h-title { margin: 6px 0 10px; font-size: 17px; font-weight: 800; }
    #tabHome .h-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; margin-bottom: 22px; }
    @media (min-width: 760px) { .c-wide #tabHome .h-cards { grid-template-columns: repeat(5, minmax(0, 1fr)); } } /* (five across, like the mock-up) */
    #tabHome .h-cards button { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; height: auto; min-height: 108px; padding: 14px; border: 1px solid #dde2ec; border-radius: 18px; background: #fff; box-shadow: 0 1px 2px rgba(29,36,51,.04); color: #1d2433; font: inherit; text-align: left; cursor: pointer; }
    #tabHome .h-cards button:hover, #tabHome .h-cards button:focus-visible { border-color: #2f6bff; box-shadow: 0 4px 14px rgba(47,107,255,.14); }
    #tabHome .h-cards button > span { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
    #tabHome .h-cards button > span b { font-size: 15px; }
    #tabHome .h-cards small { color: #5b6478; font-size: 12.5px; line-height: 1.35; }
    #tabHome .h-glyph { flex: none; display: grid; place-items: center; min-width: 44px; height: 44px; padding: 0 8px; box-sizing: border-box; border-radius: 12px; background: #e8efff; color: #1e4fc2; font-size: 15px; font-weight: 800; }
    #tabHome .run .h-glyph { background: #e7f6ec; color: #11633a; }
    #tabHome .kids .h-glyph { background: #fff1e6; color: #9a3c00; }
    /* This lesson: the board's prepared polls, and the next one for this class */
    #tabHome .h-lesson { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; margin: 0 0 20px; padding: 18px 20px; border: 1px solid #c9d8ff; border-radius: 20px; background: #fff; box-shadow: 0 6px 18px rgba(47,107,255,.1); }
    #tabHome .h-l-count { flex: none; display: grid; place-items: center; width: 52px; height: 52px; border-radius: 14px; background: #2f6bff; color: #fff; font-size: 18px; font-weight: 800; }
    #tabHome .h-l-text { flex: 1 1 260px; min-width: 0; height: auto; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; margin: -6px; padding: 6px; border: 0; border-radius: 10px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    #tabHome .h-l-text:hover, #tabHome .h-l-text:focus-visible { background: #f3f6ff; }
    #tabHome .h-l-text:disabled { cursor: default; background: none; }
    #tabHome .h-l-text small { color: #5b6478; font-size: 12px; font-weight: 700; letter-spacing: .03em; text-transform: uppercase; }
    #tabHome .h-l-text b { font-size: 16px; }
    #tabHome .h-l-text span { color: #3a4256; font-size: 14px; overflow-wrap: anywhere; }
    #tabHome .h-l-acts { display: flex; flex-wrap: wrap; gap: 8px; }
    #tabHome .h-l-acts button { min-height: 48px; padding: 0 20px; border-radius: 14px; font: inherit; font-weight: 700; cursor: pointer; }
    #tabHome .h-primary { border: 0; background: #2f6bff; color: #fff; }
    #tabHome .h-primary:hover { background: #2559e0; }
    #tabHome .h-secondary { border: 1px solid rgba(29,36,51,.15); background: #fff; color: #1d2433; }
    /* The Poll tab shows either the poll (setting one up, or the one on now) or the prepared polls */
    #tabPoll.prep-mode > :not(.prep-part) { display: none !important; }
    #tabPoll:not(.prep-mode) > .prep-part { display: none !important; }
    #tabPoll .pr-head { display: flex; align-items: center; gap: 10px; margin: 0 0 12px; }
    #tabPoll .pr-head > span { display: flex; flex-direction: column; min-width: 0; }
    #tabPoll .pr-head b { font-size: 16px; }
    #tabPoll .pr-head small { color: #5b6478; font-size: 12.5px; }
    #tabPoll .p-to-prep { width: 100%; margin: 0 0 12px; justify-content: space-between; }
    #tabPoll .p-next { flex: none; padding: 2px 9px; border-radius: 99px; background: #2f6bff; color: #fff; font-size: 12px; font-weight: 700; }
    #tabPoll .p-brow.next { background: #f3f6ff; border-radius: 10px; }
    #tabPoll .pr-head .s-small { white-space: nowrap; }
    #tabPoll #prBack, #tabPoll .pr-head b { display: none; } /* (the panel's head: back arrow and title) */
    /* each row: the page and the question on one line, then its status, Edit and Start together on the right */
    #tabPoll.prep-mode .p-brow { flex-wrap: wrap; justify-content: flex-end; row-gap: 6px; padding: 10px 6px; }
    #tabPoll.prep-mode .p-brow .p-bq { flex: 1 1 calc(100% - 72px); }
    /* The poll editor */
    #tabPoll .s-small { min-height: 34px; padding: 0 12px; border: 0; border-radius: 10px; background: rgba(29,36,51,.07); color: inherit; font: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer; white-space: nowrap; }
    #tabPoll .pe-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 10px; }
    #tabPoll .pe-kind { padding: 6px 12px; border-radius: 999px; background: #e8efff; color: #1e4fc2; font-weight: 800; font-size: 14px; }
    #tabPoll .pe-where { flex-basis: 100%; color: #5b6478; font-size: 13px; font-weight: 700; }
    #tabPoll #pKind { margin-bottom: 10px; }
    #tabPoll .p-words { display: flex; flex-direction: column; gap: 6px; margin: 8px 0 4px; }
    #tabPoll .p-word { display: flex; align-items: center; gap: 8px; }
    #tabPoll .p-word b { flex: none; width: 28px; text-align: center; font-weight: 800; color: #1e4fc2; }
    #tabPoll .p-word input { flex: 1; min-width: 0; margin: 0; }
    #tabPoll .p-preview { margin: 12px 0; padding: 10px 12px; border-radius: 12px; background: rgba(29,36,51,.04); }
    #tabPoll .p-preview small { display: block; margin-bottom: 6px; color: #5b6478; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; }
    #tabPoll #pPreviewChoices { display: flex; flex-wrap: wrap; gap: 6px; }
    #tabPoll #pPreviewChoices span { padding: 6px 10px; border-radius: 10px; background: #fff; box-shadow: inset 0 0 0 1px rgba(29,36,51,.1); font-size: 13.5px; font-weight: 700; }
    #tabPoll.editor-on #pToPrep { display: none !important; }
    /* Start now and Save stay in reach at the bottom while the rest scrolls */
    #tabPoll .p-go { position: sticky; bottom: -20px; z-index: 2; display: flex; gap: 8px; margin: 0 -4px; padding: 8px 4px 24px; background: var(--panel, var(--bar, #fff)); box-shadow: 0 -10px 12px -10px rgba(29,36,51,.25); }
    #tabPoll .p-go .pick-btn { flex: 1; margin: 0; }
    #tabPoll .p-go .pick-btn.secondary { background: #fff; color: #1d2433; box-shadow: inset 0 0 0 1px rgba(29,36,51,.18); }
    #tabPoll .p-go .pick-btn:disabled { opacity: .45; cursor: default; }
    #tabPoll .p-go-under { display: flex; align-items: center; gap: 8px; margin: 6px 0 12px; }
    #tabPoll .p-go-under .note { flex: 1; margin: 0; }
    #tabPoll #pSetup.editing #pPageBox, #tabPoll #pSetup.editing #pResume { display: none !important; }
    #tabPoll .p-edit { flex: none; min-height: 34px; padding: 0 10px; border: 0; border-radius: 10px; background: rgba(29,36,51,.07); color: inherit; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
  `;

  function fmtTime(ms) {
    const secs = Math.max(0, Math.ceil(ms / 1000 - 0.001));
    const h = Math.floor(secs / 3600), m = Math.floor(secs / 60) % 60, s = secs % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${Math.floor(secs / 60)}:${String(s).padStart(2, '0')}`;
  }

  /**
   * opts: {
   *   tabs, body: elements to fill (the tab buttons; the timer and names sections),
   *   send(msg), notice(text, ms), connected() → bool,
   *   self: 'pad' | 'board' (which screen this is: a class saved here closes this editor, not the other screen's),
   *   deviceSound: offer "Chime on this device too" (the pad; the whiteboard is on the PC, which chimes anyway),
   *   store: { get(key), set(key, value) } for remembered choices,
   *   onTimer(state, text): the timer changed or ticked (for a badge on the button that opens the panel),
   *   openGrid(url): show the teacher's grid of student boards (Students tab),
   *   onStudents(msg): news of the class (for a "waiting" badge on the button that opens the panel),
   * }
   * Call .opened() when the panel is shown, and .onMessage(msg) with every message from the PC (true if it was ours).
   */
  function Panel(opts) {
    const { send, notice } = opts;
    let renderNow = () => {}; // the Right now bar (set up once the panel is ready: until then there's nothing to show)
    const connected = opts.connected || (() => true);
    const root = opts.body.ownerDocument;
    opts.tabs.innerHTML = TABS;
    opts.tabs.className = 'c-head';
    opts.tabs.removeAttribute('role');
    opts.body.innerHTML = BODY(!!opts.deviceSound);
    opts.body.querySelectorAll('details.c-more').forEach(d => {
      const k = 'padlink.more.' + d.id;
      try { d.open = localStorage.getItem(k) === '1'; } catch { }
      d.addEventListener('toggle', () => { try { localStorage.setItem(k, d.open ? '1' : '0'); } catch { } });
    });
    const $ = (s) => root.querySelector(s);
    const $$ = (s) => [...root.querySelectorAll(s)];
    // PadLink in a browser on a computer (go/class-host.js): no students yet, so Home shows only Run the class, without
    // Eyes up, and Setup only the lists and sounds. joinOnly (go/students-host.js): students can join, follow the
    // teacher's pages, answer polls, be seen on the grid and work in teams, but the rest of their tools come later, so
    // Open the class, Pages and pace, Their boards, Teams and the polls stay (the CSV is downloaded and the PDF reports
    // printed on this computer; kept results stay in this browser).
    // (The iPad hears so in the browser's hello: noStudents() below.)
    let studentsOff = false, keptWhere = 'on this PC';
    function noStudents(joinOnly = !!window.PADLINK_STUDENTS_JOIN) {
      studentsOff = !joinOnly;
      const polls = $('[data-hkind]') && $('[data-hkind]').parentElement;
      for (const cards of joinOnly ? [] : [polls, $('.h-cards.kids')]) {
        if (!cards) continue;
        cards.style.display = 'none';
        const title = cards.previousElementSibling;
        if (title && title.classList.contains('h-title')) title.style.display = 'none';
      }
      // (With students in a browser-hosted class: Eyes up and Students can use (Raise hand among them) are there too.)
      for (const el of $$('[data-su="joining"], #suPc' + (joinOnly ? '' : ', [data-htool="eyes"], [data-su="tools"], [data-su="polls"]'))) el.style.display = 'none';
      if (joinOnly) {
        keptWhere = 'in this browser';
        // (Polls checking themselves come in a later step. The poll and wall reports print here.)
        for (const el of $$('.h-cards.kids [data-htool]:not([data-htool="students"]):not([data-htool="pages"]):not([data-htool="boards"]):not([data-htool="teams"]):not([data-htool="wall"]), #sCheckRow, #sCornerRow')) el.style.display = 'none';
        $('#pSave summary').textContent = 'Reports (PDF or spreadsheet)';
        $('#sWallsBox .note').textContent = 'A PDF of a wall: a picture of it, then each student’s words and drawing. Tick two walls (the start of a unit and later) to see each student’s two notes side by side. It opens in the print window on this computer: choose Save as PDF.';
        $('#pSave .note').textContent = 'PDF report: a printable summary of every closed poll (bars, percent correct, what to reteach, each student’s answers and score); it opens in the print window on this computer: choose Save as PDF. Export as CSV: the same answers as a spreadsheet, downloaded. Polls are deleted when you close the class.';
      }
      renderNow();
    }
    if (window.PADLINK_NO_STUDENTS) noStudents();

    const prefs = { pcSound: true, padSound: true, handSound: true, lobbySound: true, ticking: true, tab: 'home' };
    try { Object.assign(prefs, JSON.parse(opts.store.get('class') || '{}')); } catch { /* old or broken: defaults */ }
    const savePrefs = () => opts.store.set('class', JSON.stringify(prefs));

    // The Students tab is four screens, each reached from its own Home card: the class itself (join code, who's here,
    // hands), Pages and pace, Teams, and the Class wall. Each shows only its own parts (data-sv).
    const SVIEW = { students: 'class', pages: 'pages', teams: 'teams', wall: 'wall' };
    const NEED_OPEN = {
      pages: 'Open the class first. Then choose who turns the pages: you, or each student at their own pace, on the pages you choose.',
      teams: 'Open the class first: teams are made from the students who join.',
      wall: 'Open the class first: each student who joins gets a note on the class wall.',
    };
    const onStudentsTab = () => !!SVIEW[prefs.tab];
    function showView() {
      const v = SVIEW[prefs.tab] || 'class';
      for (const el of $$('#tabStudents [data-sv]')) el.classList.toggle('sv-off', !el.dataset.sv.split(' ').includes(v));
      $('#sNeedOpen').hidden = !NEED_OPEN[v];
      $('#sNeedOpen').textContent = NEED_OPEN[v] || '';
    }
    function showTab(tab) {
      prefs.tab = ['timer', 'names', 'students', 'pages', 'teams', 'wall', 'poll', 'prep', 'setup'].includes(tab) ? tab : 'home';
      savePrefs();
      const prep = prefs.tab === 'prep'; // the prepared polls: a view of the Poll tab, reached from Home
      for (const b of opts.tabs.querySelectorAll('button')) b.classList.toggle('on', b.dataset.ctab === (prep ? 'home' : prefs.tab));
      $('#tabPoll').classList.toggle('prep-mode', prep);
      renderHead();
      if (prep) $('#pBoardFold').open = true;
      $('#tabHome').hidden = prefs.tab !== 'home';
      $('#tabSetup').hidden = prefs.tab !== 'setup';
      opts.body.classList.toggle('c-on-home', prefs.tab === 'home' || prefs.tab === 'setup'); // (light gray, white cards)
      renderWidth();
      $('#tabTimer').hidden = prefs.tab !== 'timer';
      $('#tabNames').hidden = prefs.tab !== 'names';
      $('#tabStudents').hidden = !onStudentsTab();
      showView();
      $('#tabPoll').hidden = prefs.tab !== 'poll' && !prep;
      if (onStudentsTab() || prefs.tab === 'poll' || prefs.tab === 'home' || prep) send({ t: 'students' });
    }
    for (const b of opts.tabs.querySelectorAll('button')) b.addEventListener('click', () => showTab(b.dataset.ctab));

    // --- sound: Safari only plays audio after a tap, so the audio is switched on by taps in this panel ---

    let audio = null;
    function unlockAudio() {
      if (!opts.deviceSound) return;
      try {
        audio = audio || new (window.AudioContext || window.webkitAudioContext)();
        if (audio.state === 'suspended') audio.resume();
      } catch { /* no Web Audio */ }
    }

    if (opts.deviceSound) root.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });

    /** Raise hand: two soft notes, falling (different from the timer's, so it's clear which it is). */
    function handChime() {
      if (!audio) return;
      const t0 = audio.currentTime + 0.05;
      [[1318.51, 0], [987.77, 0.22]].forEach(([f, offset]) => {
        const at = t0 + offset;
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.25, at + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
        osc.connect(gain).connect(audio.destination);
        osc.start(at);
        osc.stop(at + 1);
      });
    }

    /** Someone's waiting to be let in: two low notes, rising (the PC's too), unlike the hand's falling pair. */
    function lobbyChime() {
      if (!audio) return;
      const t0 = audio.currentTime + 0.05;
      [[783.99, 0], [1046.5, 0.18]].forEach(([f, offset]) => {
        const at = t0 + offset;
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.25, at + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.8);
        osc.connect(gain).connect(audio.destination);
        osc.start(at);
        osc.stop(at + 0.9);
      });
    }

    /** The same three rising bell notes as the PC, twice (the timer) or once (a poll's time ran out). */
    function chime(once) {
      if (!audio) return;
      const t0 = audio.currentTime + 0.05;
      const notes = [880, 1108.73, 1318.51];
      (once === true ? [0, 0.16, 0.32] : [0, 0.16, 0.32, 1, 1.16, 1.32]).forEach((offset, i) => {
        const at = t0 + offset;
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'sine';
        osc.frequency.value = notes[i % 3];
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.3, at + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.1);
        osc.connect(gain).connect(audio.destination);
        osc.start(at);
        osc.stop(at + 1.2);
      });
    }

    // --- timer ---

    let timer = { state: 'idle', remainingMs: 0, endsAt: 0 };
    const timerLeft = () => (timer.state === 'running' ? Math.max(0, timer.endsAt - performance.now()) : timer.remainingMs);

    function renderTimer() {
      const left = timerLeft();
      const display = $('#tDisplay');
      display.textContent = timer.state === 'idle' ? '0:00' : fmtTime(left);
      display.className = 't-display ' + timer.state;
      $('#tState').textContent = {
        idle: 'Shows in the bottom-right corner of the PC screen',
        running: 'Counting down on the PC screen',
        paused: 'Paused',
        done: 'Time’s up!',
      }[timer.state] || '';
      const pause = $('#tPause');
      pause.disabled = timer.state !== 'running' && timer.state !== 'paused';
      pause.textContent = timer.state === 'paused' ? 'Resume' : 'Pause';
      $('#tStop').disabled = timer.state === 'idle';
      if (opts.onTimer) opts.onTimer(timer.state, timer.state === 'done' ? '0:00' : fmtTime(left));
      renderNow();
      renderHead();
    }
    setInterval(() => { if (timer.state === 'running') renderTimer(); }, 250);

    function onTimer(msg) {
      timer = { state: msg.state, remainingMs: msg.remainingMs, endsAt: performance.now() + msg.remainingMs };
      if (typeof msg.boxSize === 'number') for (const b of $$('[data-tsize]')) { const on = Number(b.dataset.tsize) === msg.boxSize; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
      renderTimer();
      if (msg.expired) {
        if (opts.deviceSound && prefs.padSound) chime();
        if (opts.timesUp) opts.timesUp(); else notice('Time’s up!', 4000); // one blue alert per screen
      }
    }

    function sendTimer(cmd, seconds) {
      unlockAudio();
      send({ t: 'timer', cmd, seconds, pcSound: prefs.pcSound });
    }
    for (const b of $$('.t-presets button')) b.addEventListener('click', () => sendTimer('start', Number(b.dataset.secs)));
    $('#tCustom').addEventListener('submit', (e) => {
      e.preventDefault();
      const secs = (Number($('#tMin').value) || 0) * 60 + (Number($('#tSec').value) || 0);
      if (secs <= 0) { notice('Type the minutes and/or seconds first.'); return; }
      sendTimer('start', secs);
      root.activeElement.blur(); // put the keyboard away
    });
    $('#tAdd').addEventListener('click', () => sendTimer('add', 30));
    for (const b of $$('[data-tsize]')) b.addEventListener('click', () => send({ t: 'timer', cmd: 'size', boxSize: Number(b.dataset.tsize) }));
    $('#tPause').addEventListener('click', () => sendTimer(timer.state === 'paused' ? 'resume' : 'pause'));
    $('#tStop').addEventListener('click', () => sendTimer('stop'));
    $('#tPcSound').checked = prefs.pcSound;
    $('#tPcSound').addEventListener('change', (e) => { prefs.pcSound = e.target.checked; savePrefs(); sendTimer('sound'); });
    if (opts.deviceSound) {
      $('#tPadSound').checked = prefs.padSound;
      $('#tPadSound').addEventListener('change', (e) => { prefs.padSound = e.target.checked; savePrefs(); if (e.target.checked) chime(); });
    }

    // --- name picker ---

    let rosters = { rosters: [], active: null, eachOnce: true, style: 'wheel' };
    let editing = null;      // null = not editing; '' = a new class; otherwise the id of the class being edited
    let pickWait = 0;    // waiting for the name to show (the wheel is spinning): Spin again starts a fresh spin
    let pickSending = 0; // waiting for the PC to answer a Spin (a moment)
    // Hold Pick a name (iPad and iPhone only, never the PC's own screen, which the class sees): choose who it lands on,
    // or who's left out today. null = not open; 'pick' or 'out' = which.
    let choosing = null;

    // What the picker picks from: a class (students), a list (group topics, who goes first…) or numbers (a range)
    const kindOf = (r) => (r && (r.kind === 'list' || r.kind === 'numbers') ? r.kind : 'class');
    const pickSource = () => (['class', 'list', 'numbers'].includes(prefs.pickSource) ? prefs.pickSource : 'class');
    const sourceLists = () => rosters.rosters.filter((r) => kindOf(r) === pickSource());
    const currentRoster = () => { const l = sourceLists(); return l.find((r) => r.id === rosters.active) || l[0]; };

    function renderNames() {
      const src = pickSource();
      const has = sourceLists().length > 0;
      const inEditor = editing !== null;
      for (const b of $$('#nSource button')) { const on = b.dataset.src === src; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
      $('#nSource').hidden = inEditor;
      $('#nNumbers').hidden = src !== 'numbers' || inEditor || !!choosing;
      const nums = src === 'numbers' ? sourceLists()[0] : null;
      if (nums && !$('#nFrom').matches(':focus') && !$('#nTo').matches(':focus')) { $('#nFrom').value = nums.from; $('#nTo').value = nums.to; }
      $('#nSetNums').textContent = nums ? 'Use these numbers' : 'Start';
      $('.n-roster').hidden = src === 'numbers';
      $('#nEmptyText').textContent = src === 'list' ? 'Add a list of things to pick from: group topics, who goes first, stations. The picker spins on the PC screen for everyone to see.'
        : 'Add a class list, then pick names at random. The picker spins on the PC screen for everyone to see.';
      $('#nAddFirst').textContent = src === 'list' ? 'Add a list' : 'Add a class';
      $('#nPick').textContent = src === 'numbers' ? 'Pick a number' : src === 'list' ? 'Pick one' : 'Pick a name';
      $('#nEmpty').hidden = has || inEditor || src === 'numbers';
      $('#nMain').hidden = !has || inEditor || !!choosing;
      $('#nEditor').hidden = !inEditor;
      $('#nChoose').hidden = !has || inEditor || !choosing;
      if (!has) return;

      const r = currentRoster();
      rosters.active = r.id;
      const sel = $('#nRoster');
      sel.innerHTML = '';
      for (const x of sourceLists()) {
        const opt = root.createElement('option');
        opt.value = x.id;
        opt.textContent = `${x.name} (${x.students.length})`;
        sel.appendChild(opt);
      }
      sel.value = r.id;
      for (const b of $$('#nStyle button')) b.classList.toggle('on', b.dataset.style === rosters.style);
      for (const b of $$('#nMode button')) b.classList.toggle('on', (b.dataset.once === '1') === rosters.eachOnce);

      const out = r.out || [];
      const notYet = r.students.filter((s) => !r.called.includes(s) && !out.includes(s)).length;
      $('#nLeft').textContent = r.students.length === 0 ? 'This class has no names yet: tap Edit.'
        : (rosters.eachOnce ? `${notYet} of ${r.students.length - out.length} not picked yet` : `${r.students.length - out.length} names`)
          + (out.length && opts.self === 'pad' ? ` · ${out.length} left out today` : '');
      if (choosing) renderChoose(r);
      $('#nReset').hidden = !rosters.eachOnce || r.called.length === 0;
      $('#nPick').disabled = r.students.length === 0 || pickSending !== 0;
    }

    function onRosters(msg) {
      setTimeout(() => { try { renderSetupLists(); } catch { /* (Setup not ready yet) */ } }, 0);
      // Keep this screen's unsent choices (style, mode, class) unless this screen just saved a class.
      const keep = { active: rosters.active, eachOnce: rosters.eachOnce, style: rosters.style };
      const first = !rosters.loaded;
      rosters = { rosters: msg.rosters || [], active: msg.active, eachOnce: msg.eachOnce !== false, style: msg.style === 'flash' ? 'flash' : 'wheel', loaded: true };
      if (!first) Object.assign(rosters, keep);
      if (msg.saved && (!msg.by || msg.by === opts.self)) {
        rosters.active = msg.saved;
        editing = null;
      }
      if (editing && !rosters.rosters.some((r) => r.id === editing)) editing = null; // deleted
      renderNames();
      renderStudentLists();
    }

    function onPicked(msg) {
      clearTimeout(pickWait);
      clearTimeout(pickSending);
      pickSending = 0;
      // Show the name here when it lands on the PC screen, not before (no spoilers for the teacher holding the iPad).
      pickWait = setTimeout(() => {
        pickWait = 0;
        const result = $('#nResult');
        result.className = 'n-result';
        result.textContent = msg.name;
        if (msg.wrapped) notice('Everyone had been picked, so the list started over.', 6000);
        renderNames();
      }, msg.ms || 0);
      if (msg.by && msg.by !== opts.self) { // picked on the other screen: show it's happening here too
        const result = $('#nResult');
        result.className = 'n-result waiting';
        result.textContent = 'Picking on the PC…';
      }
      renderNames();
    }

    function startPick(name) {
      const r = currentRoster();
      if (!r || pickSending) return; // (still spinning is fine: Spin again starts a fresh spin with a new name)
      if (!connected()) { notice('Not connected to the PC.'); return; }
      send({ t: 'pick', id: r.id, eachOnce: rosters.eachOnce, style: rosters.style, ticking: prefs.ticking, ...(name ? { name } : {}) });
      clearTimeout(pickWait);
      pickWait = 0;
      const result = $('#nResult');
      result.className = 'n-result waiting';
      result.textContent = rosters.style === 'wheel' ? 'Spinning on the PC…' : 'Picking on the PC…';
      pickSending = setTimeout(() => { pickSending = 0; renderNames(); }, 10000); // no answer: let them try again
      $('#nPick').disabled = true;
    }
    let held = false; // the hold opened the sheet: the tap that ends it isn't a pick
    $('#nPick').addEventListener('click', () => { if (held) { held = false; return; } startPick(); });

    // The sheet: every name as a button. Land on: a tap spins the PC's picker and lands on that name, exactly as a random
    // pick looks (the same wheel or flashing names, the same time, ticking and "everyone once" count). Leave out today:
    // a tap leaves the name out of random picks until tomorrow (absent, or not ready to be put on the spot).
    function renderChoose(r) {
      for (const b of $$('#nChooseMode button')) b.classList.toggle('on', b.dataset.cm === choosing);
      const out = r.out || [], q = $('#nFind').value.trim().toLowerCase();
      const group = (s) => (out.includes(s) ? 2 : rosters.eachOnce && r.called.includes(s) ? 1 : 0);
      const names = r.students.filter((s) => !q || s.toLowerCase().includes(q));
      if (choosing === 'pick') names.sort((a, b) => group(a) - group(b)); // not picked yet first (the list's own order otherwise)
      const list = $('#nChooseList');
      list.innerHTML = '';
      for (const s of names) {
        const b = root.createElement('button');
        b.type = 'button';
        const g = group(s);
        b.className = 'n-name' + (g === 2 ? ' out' : g === 1 ? ' done' : '');
        const tag = g === 2 ? 'out today' : g === 1 ? 'picked' : '';
        b.innerHTML = '<span></span>' + (tag ? `<small>${tag}</small>` : '');
        b.firstChild.textContent = s;
        b.addEventListener('click', () => {
          if (choosing === 'pick') { choosing = null; $('#nFind').value = ''; startPick(s); renderNames(); return; }
          const next = out.includes(s) ? out.filter((x) => x !== s) : [...out, s];
          r.out = next; // shows at once; the PC sends everyone the list back
          send({ t: 'pickOut', id: r.id, names: next });
          renderNames();
        });
        list.appendChild(b);
      }
      if (!names.length) list.innerHTML = '<p class="note">No name matches.</p>';
      $('#nChooseNote').textContent = choosing === 'pick'
        ? 'Tap a name: the PC picks it the usual way, with the wheel or flashing names, and lands on it.'
        : `Left-out names aren't picked at random${out.length ? ` (${out.length} today)` : ''}. Tomorrow everyone is back in.`;
    }
    function openChoose(mode) {
      choosing = mode;
      $('#nFind').value = '';
      renderNames();
    }
    if (opts.self === 'pad') {
      const btn = $('#nPick');
      let hold = 0;
      btn.classList.add('holdable');
      btn.addEventListener('pointerdown', () => {
        held = false;
        clearTimeout(hold);
        hold = setTimeout(() => { held = true; if (navigator.vibrate) navigator.vibrate(10); openChoose('pick'); }, 550);
      });
      for (const type of ['pointerup', 'pointercancel', 'pointerleave']) btn.addEventListener(type, () => clearTimeout(hold));
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
      $('#nChooseX').addEventListener('click', () => { choosing = null; renderNames(); });
      for (const b of $$('#nChooseMode button')) b.addEventListener('click', () => { choosing = b.dataset.cm; renderNames(); });
      $('#nFind').addEventListener('input', () => renderNames());
    }
    for (const b of $$('#nSource button')) b.addEventListener('click', () => { prefs.pickSource = b.dataset.src; savePrefs(); choosing = null; $('#nResult').textContent = ''; renderNames(); });
    $('#nNumbers').addEventListener('submit', (e) => {
      e.preventDefault();
      const from = Math.round(Number($('#nFrom').value)), to = Math.round(Number($('#nTo').value));
      if (!Number.isFinite(from) || !Number.isFinite(to) || $('#nFrom').value === '' || $('#nTo').value === '') { notice('Type the first and the last number.'); return; }
      if (Math.abs(to - from) + 1 > 200) notice('Up to 200 numbers: the range was shortened.', 4000);
      if (!connected()) { notice('Not connected to the PC.'); return; }
      send({ t: 'rosterNumbers', from, to });
      root.activeElement && root.activeElement.blur && root.activeElement.blur();
    });
    $('#nRoster').addEventListener('change', (e) => {
      choosing = null;
      rosters.active = e.target.value;
      $('#nResult').textContent = '';
      renderNames();
    });
    for (const b of $$('#nStyle button')) b.addEventListener('click', () => { rosters.style = b.dataset.style; renderNames(); });
    for (const b of $$('#nMode button')) b.addEventListener('click', () => { rosters.eachOnce = b.dataset.once === '1'; renderNames(); });
    $('#nReset').addEventListener('click', () => { const r = currentRoster(); if (r) send({ t: 'pickReset', id: r.id }); });
    $('#nHide').addEventListener('click', () => send({ t: 'pickHide' }));
    $('#nTicking').checked = prefs.ticking;
    $('#nTicking').addEventListener('change', (e) => { prefs.ticking = e.target.checked; savePrefs(); });

    // Editing a class list: a table, one row per student (name; home team and seat optional), with ＋ Add student and a
    // ✕ at the end of each row (it asks first). Pasting a list from a spreadsheet into a name box fills the rows.
    let editingKind = 'class';
    function openEditor(roster) {
      editing = roster ? roster.id : '';
      editingKind = roster ? kindOf(roster) : pickSource() === 'list' ? 'list' : 'class';
      $('#nEditor').classList.toggle('is-list', editingKind === 'list'); // (a list has no teams or seats)
      $('#nEditorTitle').textContent = editingKind === 'list' ? (roster ? 'Edit list' : 'New list') : roster ? 'Edit class' : 'New class';
      $('#nName').placeholder = editingKind === 'list' ? 'List name, e.g. Group topics' : 'Class name, e.g. Period 3';
      $('#nName').value = roster ? roster.name : '';
      $('#nRows').textContent = '';
      for (const s of roster ? roster.students : []) {
        const ts = roster.seats && Object.entries(roster.seats).find(([n]) => n.toLowerCase() === s.toLowerCase());
        addRow({ name: s, team: ts ? ts[1][0] : '', seat: ts && ts[1][1] ? ts[1][1] : '' });
      }
      if (!$('#nRows').children.length) addRow();
      $('.n-seats').open = false;
      $('#nDelete').hidden = !roster;
      countNames();
      renderNames();
    }

    /** A row for one student; after <paramref name="before"/> if given, otherwise at the end. Returns the row. */
    function addRow(v = {}, after = null) {
      const row = root.createElement('div');
      row.className = 'n-row';
      row.innerHTML = '<input class="n-nm" maxlength="60" placeholder="Name" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="Name">'
        + '<input class="n-tm" maxlength="2" inputmode="numeric" placeholder="–" autocomplete="off" aria-label="Home team">'
        + '<input class="n-st" maxlength="1" inputmode="numeric" placeholder="–" autocomplete="off" aria-label="Seat">'
        + '<button type="button" class="n-del" aria-label="Remove this student" title="Remove this student">✕</button>';
      row.querySelector('.n-nm').value = v.name || '';
      row.querySelector('.n-tm').value = v.team || '';
      row.querySelector('.n-st').value = v.seat || '';
      if (after && after.parentNode) after.after(row); else $('#nRows').appendChild(row);
      return row;
    }
    const rows = () => [...$('#nRows').querySelectorAll('.n-row')];
    const rowValue = (r) => ({ name: r.querySelector('.n-nm').value.trim(), team: r.querySelector('.n-tm').value.trim(), seat: r.querySelector('.n-st').value.trim() });

    // Numbers only in the team and seat boxes.
    $('#nRows').addEventListener('input', (e) => {
      if (e.target.matches('.n-tm, .n-st')) e.target.value = e.target.value.replace(/\D/g, '');
      e.target.closest('.n-row')?.classList.remove('bad');
      countNames();
    });
    // ✕: a blank row goes at once; a student only after asking (an accidental tap shouldn't lose a name).
    $('#nRows').addEventListener('click', (e) => {
      const del = e.target.closest('.n-del');
      if (!del) return;
      const row = del.closest('.n-row'), v = rowValue(row);
      if (v.name && !confirm(`Remove ${v.name} from this class list?`)) return;
      row.remove();
      if (!rows().length) addRow();
      countNames();
    });
    // Enter: on to the next row's name (a new row at the end), so a list can be typed straight in.
    $('#nRows').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const row = e.target.closest('.n-row');
      const next = row.nextElementSibling || addRow({}, row);
      next.querySelector('.n-nm').focus();
      countNames();
    });
    // Pasting several lines (or spreadsheet columns) into a name box: one row each, from that row on.
    $('#nRows').addEventListener('paste', (e) => {
      if (!e.target.matches('.n-nm')) return;
      const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
      if (!/[\r\n\t]/.test(text.trim())) return; // one name: an ordinary paste
      e.preventDefault();
      const list = parseList(text);
      if (!list.length) return;
      let row = e.target.closest('.n-row');
      list.forEach((v, i) => {
        if (i > 0) row = row.nextElementSibling && !rowValue(row.nextElementSibling).name ? row.nextElementSibling : addRow({}, row);
        row.querySelector('.n-nm').value = v.name;
        row.querySelector('.n-tm').value = v.team || '';
        row.querySelector('.n-st').value = v.seat || '';
      });
      countNames();
      notice(`Added ${list.length} name${list.length === 1 ? '' : 's'}.`, 2500);
    });
    $('#nAddRow').addEventListener('click', () => {
      const last = rows().at(-1);
      const row = last && !rowValue(last).name ? last : addRow();
      row.querySelector('.n-nm').focus();
      countNames();
    });

    /** Lines of a pasted list: "name", "name<tab>team<tab>seat" or "name, team, seat"; a header row is skipped. */
    const TEAM_SEAT = /^(.*?)\s*[\t,;]\s*(?:team\s*)?(\d{1,2})\s*(?:[\t,;]\s*(?:seat\s*)?(\d{1,2})\s*)?$/i;
    function parseList(text) {
      const lines = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      // One row of names across (tabs or semicolons, no numbers): a name each.
      if (lines.length === 1 && /[\t;]/.test(lines[0]) && !/\d/.test(lines[0])) return lines[0].split(/[\t;]/).map((s) => ({ name: s.trim() })).filter((v) => v.name);
      const out = [];
      for (const line of lines) {
        const m = line.match(TEAM_SEAT);
        const team = m && m[1].trim() ? Number(m[2]) : 0;
        if (/name/i.test(line) && /team|seat/i.test(line) && !team) continue; // a spreadsheet's header row
        if (team >= 1 && team <= 30) out.push({ name: m[1].trim().replace(/[,;]+$/, '').trim(), team, seat: Number(m[3]) >= 1 && Number(m[3]) <= 5 ? Number(m[3]) : '' });
        else out.push({ name: line.split('\t')[0].trim() });
      }
      return out.filter((v) => v.name);
    }

    /** The rows as the PC reads them, and what's wrong (shown, and Save waits until it's fixed). */
    function checkRows() {
      const list = [], problems = [], seen = new Map(), seats = new Map();
      for (const r of rows()) {
        r.classList.remove('bad');
        const v = rowValue(r);
        if (!v.name) { if (v.team || v.seat) { r.classList.add('bad'); problems.push('A row has a team or seat but no name.'); } continue; }
        const key = v.name.toLowerCase();
        if (seen.has(key)) { r.classList.add('bad'); seen.get(key).classList.add('bad'); problems.push(`Two students are called ${v.name}: add a last name or initial.`); continue; }
        seen.set(key, r);
        const team = v.team ? Number(v.team) : 0, seat = v.seat ? Number(v.seat) : 0;
        if (v.team && (team < 1 || team > 30)) { r.classList.add('bad'); problems.push(`${v.name}: the team is a number from 1 to 30.`); }
        if (v.seat && (seat < 1 || seat > 5)) { r.classList.add('bad'); problems.push(`${v.name}: the seat is a number from 1 to 4 (5 for a team of five).`); }
        if (seat && !team) { r.classList.add('bad'); problems.push(`${v.name} has a seat but no team.`); }
        if (team && seat) {
          const k = `${team}/${seat}`;
          if (seats.has(k)) problems.push(`Team ${team} has two students in seat ${seat} (${seats.get(k)} and ${v.name}).`);
          else seats.set(k, v.name);
        }
        list.push(team ? `${v.name}\t${team}${seat ? `\t${seat}` : ''}` : v.name);
      }
      return { list, problems: [...new Set(problems)], withTeam: list.filter((l) => l.includes('\t')).length };
    }
    function countNames() {
      const { list, problems, withTeam } = checkRows();
      const n = list.length;
      $('#nCount').textContent = problems.length ? problems[0]
        : n === 0 ? 'Type a name, or paste a list into the name box.'
        : `${n} student${n === 1 ? '' : 's'}` + (withTeam ? `, ${withTeam} with a home team` : '');
      $('#nCount').classList.toggle('bad', problems.length > 0);
    }
    $('#nAddFirst').addEventListener('click', () => openEditor(null));
    $('#nNew').addEventListener('click', () => openEditor(null));
    $('#nEdit').addEventListener('click', () => openEditor(currentRoster()));
    $('#nCancel').addEventListener('click', () => { editing = null; renderNames(); });
    $('#nEditor').addEventListener('submit', (e) => {
      e.preventDefault();
      const { list: students, problems } = checkRows();
      // Two students in one seat is only a warning; anything else waits until it's fixed.
      const blocking = problems.filter((p) => !p.includes('two students in seat'));
      if (blocking.length) { notice(blocking[0], 6000); countNames(); return; }
      if (students.length === 0) { notice('Add at least one name.'); return; }
      if (!connected()) { notice('Not connected to the PC: the list is saved there.'); return; }
      const msg = { t: 'rosterSave', name: $('#nName').value.trim() || (editingKind === 'list' ? 'My list' : 'My class'), students, kind: editingKind };
      if (editing) msg.id = editing;
      send(msg);
      root.activeElement.blur();
    });
    $('#nDelete').addEventListener('click', () => {
      const r = rosters.rosters.find((x) => x.id === editing);
      if (!r || !confirm(`Delete “${r.name}” and its list of names?`)) return;
      send({ t: 'rosterDelete', id: r.id });
      editing = null;
    });

    // --- students (Student Mode on the Chromebooks) ---

    let gridUrl = '';
    if (!root.getElementById('padlinkStudentCss')) {
      const st = root.createElement('style');
      st.id = 'padlinkStudentCss';
      st.textContent = STUDENT_CSS;
      root.head.appendChild(st);
    }
    let students = { open: false };
    function onStudents(msg) {
      if (msg.grid) gridUrl = msg.grid;
      students = msg;
      $('#sClosed').hidden = !!msg.open;
      if (!msg.open) {
        const blank = !!msg.startBlankPref;
        for (const b of $$('#sStart button')) { const on = (b.dataset.blank === '1') === blank; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
        $('#sStartNote').textContent = blank
          ? 'Each student starts with an empty board, and nothing of yours is copied until you send it: Send my page (one page), or Send all my lesson pages.'
          : 'Each student gets a copy of your lesson pages (not the ones you hide with 👁 in Pages). You lead to start.';
      }
      $('#sOpen').hidden = !msg.open;
      $('#sCloseBtn').hidden = !msg.open;
      if (msg.open) {
        $('#sInfo').textContent = `${msg.name}: ${msg.inClass} in the class, ${msg.connected} connected` + (msg.waiting ? `, ${msg.waiting} waiting` : '');
        $('#sJoinBtn').textContent = msg.joinShown ? 'Hide join code' : 'Show join code';
        $('#sJoinBtn').classList.toggle('on', !!msg.joinShown);
        $('#sCornerRow').hidden = false;
        $('#sCorner').checked = msg.joinCorner !== false;
        // The address to post in Canvas, Clever or Hapara (students type the class's code each lesson)
        $('#sLinkBox').hidden = !msg.joinAddress;
        $('#sLinkText').textContent = msg.joinAddress || '';
        $('#sCopyLink').title = msg.joinAddress ? `Copy ${msg.joinAddress}` : '';
        $('#sLinkChanged').hidden = !msg.joinChangedFrom;
        if (msg.joinChangedFrom) $('#sLinkChanged').textContent = `This PC's student address changed (it was ${msg.joinChangedFrom}). If you posted the link in Canvas, Clever or Hapara, post the new one.`;
        // Who turns the pages: You lead (Let them draw on or off) or Their own pace
        const own = msg.pace === 'own';
        for (const b of $$('#sPace button')) { const on = (b.dataset.own === '1') === own; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
        $('#sDraw').hidden = own;
        $('#sCompareBox').hidden = !msg.comparing;
        if (msg.comparing) $('#sCompareText').textContent = `Comparing ${msg.comparing} boards on the whiteboard (students see Look at the board)`;
        // Eyes up: every screen says Eyes on the teacher (either pace)
        $('#sEyes').classList.toggle('on', !!msg.eyesUp);
        $('#sEyes').textContent = msg.eyesUp ? '👀 End Eyes up' : '👀 Eyes up';
        $('#sDraw').classList.toggle('on', !!msg.drawing);
        $('#sDraw').textContent = msg.drawing ? '✏️ Stop drawing' : '✏️ Let them draw';
        $('#sKeepRow').hidden = own || msg.startBlank;
        $('#sKeepDraw').checked = !!msg.keepDrawing;
        $('#sCheckRow').hidden = !own || msg.startBlank;
        $('#sSelfCheck').checked = msg.selfCheck !== false;
        $('#sSendBox').hidden = !msg.startBlank; // with your board, students already have every page
        $('#sPaceNote').textContent = msg.eyesUp ? 'Every student’s screen says Eyes on the teacher. Their work is kept; End Eyes up gives it back.' : own
          ? (msg.startBlank ? 'Students work on their own empty boards: your lesson pages aren’t copied to them. Send my page, or Send all my lesson pages below.' : 'Students move through the pages at their own pace and write on any of them. Hidden pages aren’t sent.')
          : !msg.drawing
            ? 'Everyone watches your whiteboard live, on the page you’re on. Tap Let them draw when they should start.'
            : msg.startBlank
              ? 'Students draw on their own boards and stay on the page they’re on.'
              : (msg.keepDrawing ? 'Everyone writes on their own copy of your page, and moves with you when you turn the page.' : 'Everyone writes on their own copy of your page. Turning the page switches drawing off, so you can teach first.');
        renderRange(msg);
        renderPeople(msg);
        renderHands(msg);
        renderTeams(msg);
        renderWall(msg);
      } else renderHands({ hands: [] });
      // The Students tab says how many hands are up.
      const handsUp = msg.open ? (msg.hands || []).length : 0;
      const tabBtn = opts.tabs.querySelector('[data-ctab="students"]');
      // (how many are waiting to be let in, from any tab: a late student isn't missed)
      // (Plain since the Right now bar above every tab shows hands, who's waiting and Eyes up; a dot says there's news.)
      if (tabBtn) { tabBtn.textContent = 'Students'; tabBtn.classList.toggle('news', !!(handsUp || (msg.open && msg.waiting))); }
      renderPoll(msg);
      renderBoardWalls(msg);
      renderNow();
      $('#sHandPc').checked = msg.handPcChime !== false;
      $('#sLobbyPc').checked = msg.lobbyPcChime !== false;
      if (typeof msg.pollShuffle === 'boolean' && msg.pollShuffle !== pcPollShuffle) { pcPollShuffle = msg.pollShuffle; renderPollSetup(); }
      const r = msg.handRules;
      if (r) {
        const mins = (n) => (n === 1 ? '1 minute' : `${n} minutes`);
        $('#sHandRules').textContent = 'Students tap ✋ on their Chromebook; the PC decides when to chime, so it can’t be used to make noise. ' +
          `One chime per student${r.quiet > 0 ? ` (raising again within ${mins(r.quiet)} of lowering is silent)` : ''}, ` +
          `at most one every ${r.gap} seconds, and a reminder for a hand up ${mins(r.reminder)}. Change these in the PC's ⚙ Settings (or the whiteboard's ⚙).`;
      }
      for (const box of $$('[data-stool]')) box.checked = msg.allow ? msg.allow[box.dataset.stool] !== false : true;
      // With Remote mode on (for the iPad): students can still join through the school network, if it reaches the PC.
      $('#sViaBox').hidden = !msg.remote;
      for (const b of $$('#sVia button')) { const on = (b.dataset.net === '1') === !!msg.viaNetwork; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
      $('#sViaNote').textContent = msg.viaNetwork
        ? 'Chromebooks connect to this PC directly, so their data doesn’t count toward Remote mode’s 5 GB. Your iPad still uses Remote mode. A student on another Wi-Fi (their own phone, say): Student on another Wi-Fi? on the join code.'
        : 'Chromebooks connect through Remote mode, like your iPad. If they can reach this PC on the school network, choose School network to save Remote mode data.';
      if (opts.onStudents) opts.onStudents(msg);
    }

    /** Pages for their own pace: every page, or only some (the whiteboard's page numbers). */
    let rangeOpen = false; // "Only these pages" chosen here, not yet sent
    function renderRange(msg) {
      const from = msg.rangeFrom | 0, to = msg.rangeTo | 0, some = from > 0 || rangeOpen;
      for (const b of $$('#sRangeHow button')) { const on = (b.dataset.range === 'some') === some; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
      $('#sRangeForm').hidden = !some;
      const f = $('#sRangeFrom'), t = $('#sRangeTo');
      if (from > 0 && root.activeElement !== f && root.activeElement !== t) { f.value = String(from); t.value = String(to); }
      const own = msg.pace === 'own';
      const pages = from > 0 ? (from === to ? `page ${from}` : `pages ${from} to ${to}`) : 'every page';
      let note;
      if (msg.startBlank) note = from > 0 ? `Send all my lesson pages sends ${pages} only.` : 'Send all my lesson pages sends every page you don’t hide. Choose some to send fewer.';
      else if (!own) note = from > 0 ? `When you switch to Their own pace, students get ${pages} only (not hidden ones).` : 'Choose the pages before you switch to Their own pace: students get only those, and they arrive faster.';
      else note = from > 0
        ? `Students have ${pages}${msg.lessonPages != null ? ` (${msg.lessonPages} page${msg.lessonPages === 1 ? '' : 's'})` : ''}. Pages outside are taken off their boards, except one a student already wrote on.`
        : `Students have every page you don’t hide${msg.lessonPages != null ? ` (${msg.lessonPages})` : ''}.`;
      $('#sRangeNote').textContent = note;
    }
    for (const b of $$('#sRangeHow button')) b.addEventListener('click', () => {
      if (b.dataset.range === 'all') { rangeOpen = false; send({ t: 'studentsRange', from: 0, to: 0 }); renderRange({ ...students, rangeFrom: 0, rangeTo: 0 }); return; }
      rangeOpen = true;
      if (!$('#sRangeFrom').value) { $('#sRangeFrom').value = '1'; $('#sRangeTo').value = '5'; }
      renderRange(students);
      $('#sRangeFrom').focus();
    });
    $('#sRangeForm').addEventListener('submit', (e) => {
      e.preventDefault();
      let from = parseInt($('#sRangeFrom').value, 10), to = parseInt($('#sRangeTo').value, 10);
      if (!(from >= 1)) { notice('Type the first page’s number (1 or more).'); return; }
      if (!(to >= 1)) to = from;
      if (to < from) [from, to] = [to, from];
      rangeOpen = false;
      $('#sRangeFrom').blur(); $('#sRangeTo').blur();
      send({ t: 'studentsRange', from, to });
      notice(from === to ? `Their own pace: page ${from} only.` : `Their own pace: pages ${from} to ${to}.`, 3000);
    });

    /** Who's waiting (let in, or not) and who's in (connected or not; take out of the class). */
    function renderPeople(msg) {
      const asking = msg.asking || [], people = msg.people || [];
      // Not here yet: on the class list, not in class and not waiting (who you're waiting for), as small name chips
      const away = msg.notHere || [];
      $('#sAwayBox').hidden = !msg.open || !away.length;
      $('#sAwayTitle').textContent = `Not here yet (${away.length})`;
      const awayList = $('#sAwayList');
      awayList.textContent = '';
      for (const n of away) { const c = root.createElement('span'); c.textContent = n; awayList.appendChild(c); }
      $('#sWaitBox').hidden = !asking.length;
      $('#sWaitTitle').textContent = asking.length === 1 ? '1 waiting to be let in' : `${asking.length} waiting to be let in`;
      $('#sLetIn').hidden = asking.length < 2;
      const wait = $('#sWaitList');
      wait.textContent = '';
      for (const p of asking) {
        const row = person(p.name);
        row.append(small('Let in', 'primary', () => send({ t: 'studentsApprove', key: p.key })));
        row.append(small('Not this one', '', () => send({ t: 'studentsRemove', key: p.key })));
        wait.appendChild(row);
      }
      $('#sInTitle').textContent = people.length ? `In the class (${people.length})` : 'In the class';
      const list = $('#sInList');
      list.textContent = '';
      if (!people.length) {
        const e = root.createElement('div');
        e.className = 's-empty';
        e.textContent = 'Nobody yet. Show the join code so students can scan it.';
        list.appendChild(e);
      }
      for (const p of people) {
        const row = person(p.name, p.connected);
        if (p.remote) { // joined from another Wi-Fi, through Remote mode (its data counts toward the monthly allowance)
          const tag = root.createElement('span');
          tag.className = 's-via';
          tag.textContent = 'Remote mode';
          tag.title = `${p.name} joined from another Wi-Fi, through Remote mode`;
          row.querySelector('.s-name').after(tag);
        }
        // Raise hand for this student: on or off (off lowers their hand and hides their button).
        const hb = root.createElement('button');
        hb.className = 's-hand-off' + (p.handOff ? ' off' : '');
        hb.textContent = '✋';
        hb.title = p.handOff ? `Raise hand is off for ${p.name}: tap to switch it on` : `Switch Raise hand off for ${p.name}`;
        hb.setAttribute('aria-label', hb.title);
        hb.addEventListener('click', () => send({ t: 'handAllow', key: p.key, on: !!p.handOff }));
        row.append(hb);
        row.append(small('Remove', 'danger', () => {
          if (confirm(`Take ${p.name} out of the class? Their board is deleted. They can ask to join again.`)) send({ t: 'studentsRemove', key: p.key });
        }));
        list.appendChild(row);
      }
    }
    function person(name, connected) {
      const row = root.createElement('div');
      row.className = 's-person';
      if (connected !== undefined) {
        const dot = root.createElement('span');
        dot.className = 's-dot' + (connected ? '' : ' away');
        dot.title = connected ? 'Connected' : 'Not connected right now';
        row.appendChild(dot);
      }
      const n = root.createElement('span');
      n.className = 's-name';
      n.textContent = name;
      row.appendChild(n);
      return row;
    }
    function small(text, kind, onClick) {
      const b = root.createElement('button');
      b.className = 's-small' + (kind ? ' ' + kind : '');
      b.textContent = text;
      b.addEventListener('click', onClick);
      return b;
    }

    /** Raised hands, in the order raised, with how long each has waited (ticking here) and the note, if any. */
    let handsAt = 0, handTick = 0;
    function renderHands(msg) {
      const hands = msg.hands || [];
      handsAt = performance.now();
      $('#sHandBox').hidden = !hands.length;
      $('#sHandTitle').textContent = hands.length === 1 ? '✋ 1 hand up' : `✋ ${hands.length} hands up`;
      $('#sLowerAll').hidden = hands.length < 2;
      // On the whiteboard (which the class can see) notes never show; say where they are.
      const notes = opts.self === 'board' && hands.length > 0;
      $('#sHandPcNote').hidden = !notes;
      $('#sHandPcNote').textContent = 'Notes students add show only on your iPad or iPhone.';
      const list = $('#sHandList');
      list.textContent = '';
      for (const h of hands) {
        const row = root.createElement('div');
        row.className = 's-hand';
        const who = root.createElement('div');
        who.className = 's-who';
        const n = root.createElement('span');
        n.className = 's-name';
        n.textContent = h.name;
        who.appendChild(n);
        if (h.note) {
          const note = root.createElement('span');
          note.className = 's-note';
          note.textContent = `“${h.note}”`;
          who.appendChild(note);
        }
        const meta = root.createElement('span');
        meta.className = 's-meta' + (h.raises >= 5 ? ' busy' : '');
        meta.dataset.waited = String(h.waited || 0);
        meta.dataset.raises = String(h.raises || 1);
        who.appendChild(meta);
        row.appendChild(who);
        row.append(small('Lower', '', () => send({ t: 'handLower', key: h.key })));
        list.appendChild(row);
      }
      tickHands();
      clearInterval(handTick);
      if (hands.length) handTick = setInterval(tickHands, 1000);
    }
    function tickHands() {
      const extra = Math.floor((performance.now() - handsAt) / 1000);
      for (const m of $$('#sHandList .s-meta')) {
        const secs = Number(m.dataset.waited) + extra, raises = Number(m.dataset.raises);
        const waited = secs < 60 ? 'just now' : `waiting ${Math.floor(secs / 60)} min`;
        m.textContent = raises > 1 ? `${waited} · raised ${raises} times` : waited;
      }
    }
    $('#sLowerAll').addEventListener('click', () => send({ t: 'handLower' }));
    $('#sHandPc').addEventListener('change', (e) => send({ t: 'handPcChime', on: e.target.checked }));
    $('#sLobbyPc').addEventListener('change', (e) => send({ t: 'lobbyPcChime', on: e.target.checked }));
    if (opts.deviceSound) {
      $('#sLobbyPad').checked = prefs.lobbySound !== false;
      $('#sLobbyPad').addEventListener('change', (e) => { prefs.lobbySound = e.target.checked; savePrefs(); if (e.target.checked) { unlockAudio(); lobbyChime(); } });
      $('#sHandPad').checked = prefs.handSound;
      $('#sHandPad').addEventListener('change', (e) => { prefs.handSound = e.target.checked; savePrefs(); if (e.target.checked) { unlockAudio(); handChime(); } });
    }

    // --- teams: made from home teams or on the fly; tap a name, then another (swap) or a team's ＋ (move) ---
    let teamHow = prefs.teamHow || 'home', picked = null, lastTeams = null;
    const HOW_NOTES = {
      home: 'Your home teams and seats, from the class list.',
      mixed: 'New teammates, same seats: one seat 1, 2, 3 and 4 on each team, from different home teams. As balanced as your home teams.',
      seat: 'All the seat 1s together, all the 2s, and so on (similar levels).',
      random: 'Shuffled across the room. Seats are given out fresh.',
    };
    function renderTeams(msg) {
      const teams = msg.teams && msg.teams.list;
      lastTeams = teams || null;
      teamHow = msg.homeTeams ? (prefs.teamHow || 'home') : 'random'; // no numbers in the list: Random only; once added, the teacher's usual choice
      for (const b of $$('#sHow button')) {
        const on = b.dataset.how === teamHow;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', String(on));
        b.classList.toggle('unavail', b.dataset.how !== 'random' && !msg.homeTeams); // tapping says why
      }
      $('#sHowNote').textContent = msg.homeTeams ? HOW_NOTES[teamHow]
        : 'Only Random for now: this class list has no Team and Seat numbers. Add them in ⚙ Setup → Class lists → Edit (and Save) for Home teams, Mixed and Same seats.';
      $('#sApartRow').hidden = teamHow !== 'random' || !msg.homeTeams;
      $('#sTeamMake').hidden = !!teams;
      $('#sTeamList').hidden = !teams;
      $('#sTeamHelp').hidden = !teams;
      $('#sTeamActs').hidden = !teams;
      $('#sTeamsClear').hidden = !teams;
      $('#sTeamBoards').hidden = !teams;
      $('#sTeamBoards').textContent = msg.teamBoards ? 'End team boards' : 'Start team boards';
      $('#sTeamBoards').classList.toggle('on', !!msg.teamBoards);
      $('#sTeamBoardsNote').hidden = !teams;
      $('#sTeamBoardsNote').textContent = msg.teamBoards
        ? 'Each team works on one shared board. Students change only their own marks. See their boards shows each team\'s board: look closer, write on it or show it to the class. End team boards: everyone back on their own board (the team boards stay until you close the class).'
        : 'One shared whiteboard per team, live on every teammate\'s Chromebook. Their own boards wait, unchanged.';
      $('#sTeamsShow').textContent = msg.teamsShown ? 'Hide teams' : 'Show teams';
      $('#sTeamsShow').classList.toggle('on', !!msg.teamsShown);
      $('#sSend').textContent = teams ? 'Send my page to everyone' : 'Send my page to everyone';
      if (!teams) { picked = null; return; }
      if (picked && !teams.some((t) => t.members.some((m) => m.name === picked))) picked = null;
      const list = $('#sTeamList');
      list.textContent = '';
      for (const t of teams) {
        const box = root.createElement('div');
        box.className = 's-team';
        const head = root.createElement('div');
        head.className = 's-team-head';
        const title = root.createElement('span');
        title.textContent = `Team ${t.no}`;
        head.appendChild(title);
        const btns = root.createElement('span');
        if (picked && !t.members.some((m) => m.name === picked)) {
          const here = root.createElement('button');
          here.className = 's-here';
          here.textContent = '＋';
          here.title = `Move ${picked} to team ${t.no}`;
          here.setAttribute('aria-label', here.title);
          here.addEventListener('click', () => { send({ t: 'teamsMove', name: picked, team: t.no }); picked = null; });
          btns.appendChild(here);
        } else {
          const page = root.createElement('button');
          page.textContent = 'Send page';
          page.title = students.teamBoards ? `Add the whiteboard page you're on to team ${t.no}'s board` : `Send the whiteboard page you're on to team ${t.no} only`;
          page.addEventListener('click', () => { send({ t: 'studentsSend', team: t.no }); notice(`Sending the page you’re on to team ${t.no}…`, 3000); });
          btns.appendChild(page);
        }
        head.appendChild(btns);
        box.appendChild(head);
        for (const m of t.members) {
          const b = root.createElement('button');
          b.className = 's-member' + (m.name === picked ? ' picked' : '') + (m.connected ? '' : ' away');
          b.innerHTML = '<span class="s-seat"></span><span class="s-nm"></span>';
          b.querySelector('.s-seat').textContent = m.seat;
          b.querySelector('.s-nm').textContent = m.name;
          b.title = m.connected ? `${m.name}, seat ${m.seat}` : `${m.name}, seat ${m.seat} (not connected right now)`;
          b.addEventListener('click', () => {
            if (picked === m.name) picked = null;
            else if (picked) { send({ t: 'teamsSwap', a: picked, b: m.name }); picked = null; }
            else picked = m.name;
            renderTeams(students);
          });
          box.appendChild(b);
        }
        list.appendChild(box);
      }
    }
    for (const b of $$('#sHow button')) b.addEventListener('click', () => {
      if (b.classList.contains('unavail')) {
        notice('This class list has no home teams yet. ⚙ Setup → Class lists → Edit, fill in each student\'s Team and Seat, and Save: then Home teams, Mixed and Same seats work (the open class picks it up).', 8000);
        return;
      }
      teamHow = b.dataset.how; prefs.teamHow = teamHow; savePrefs(); renderTeams(students);
    });
    const makeTeams = () => {
      if (!connected()) { notice('Not connected to the PC.'); return; }
      send({ t: 'teamsMake', how: teamHow, apart: $('#sApart').checked });
    };
    $('#sMakeTeams').addEventListener('click', makeTeams);
    $('#sTeamsRemake').addEventListener('click', () => {
      if (confirm('Make the teams again? Everyone gets a new team and seat.')) { send({ t: 'teamsClear' }); makeTeams(); }
    });
    $('#sTeamsClear').addEventListener('click', () => { if (confirm('Clear the teams? Every Chromebook drops its team card.')) send({ t: 'teamsClear' }); });
    $('#sTeamsShow').addEventListener('click', () => send({ t: 'teamsShow', on: !students.teamsShown }));
    // ---------- the class wall (StudentClass.Wall.cs): a note each on the whiteboard page ----------
    function renderWall(msg) {
      const w = msg.wall;
      $('#sWallMakes').hidden = !!w;
      const lot = !!w && w.layout === 'lot';
      $('#sWallNote').textContent = !w
        ? 'Sticky notes on the whiteboard page you’re on, for an exit ticket, notice and wonder, or questions to come back to. Each student types or draws on their own notes only. The class sees the wall live, without names.'
        : !w.writing ? 'Writing is off: the notes stay as they are, on the whiteboard and the students’ screens.'
          : msg.drawing || msg.pace === 'own' ? 'Students write on the wall while they watch your whiteboard. Stop Let them draw (You lead) to open it again.'
            : lot ? 'Students tap ➕ New note for each idea (up to 5 each), and can change or delete their own. Drag the notes on the whiteboard to group them. Only they see their name on theirs' + (w.names ? '.' : ', and the class sees no names.')
              : (w.layout === 'nw' ? 'Each student has an I notice… and an I wonder… note, and taps one to type or draw on it.' : 'Each student taps their note to type or draw on it.')
                + ' Only they see their name on it' + (w.names ? '' : ', and the class sees no names') + '.';
      $('#sWallOn').hidden = !w;
      if (!w) return;
      $('#sWallWriting').checked = !!w.writing;
      $('#sWallNames').checked = !!w.names;
      const list = $('#sWallList');
      list.textContent = '';
      if (lot && !(w.notes || []).length) {
        const none = root.createElement('p');
        none.className = 'note';
        none.textContent = 'No notes yet.';
        list.append(none);
      }
      for (const n of w.notes || []) {
        const row = root.createElement('div');
        row.className = 's-person' + (n.hidden ? ' hid' : '');
        const words = root.createElement('div');
        words.className = 's-words';
        const who = root.createElement('b');
        who.textContent = (n.name || `Note ${n.no}`) + (n.kind === 'n' ? ' · notice' : n.kind === 'w' ? ' · wonder' : '');
        const said = root.createElement('span');
        said.textContent = n.hidden ? 'Hidden from the class' + (n.text ? ': ' + n.text.replace(/\n/g, ' ') : '')
          : (n.text ? n.text.replace(/\n/g, ' ') : n.ink ? '' : 'Nothing yet') + (n.ink ? (n.text ? ' ' : '') + '✏️ a drawing' : '');
        words.append(who, said);
        const hide = root.createElement('button');
        hide.className = 's-small';
        hide.textContent = n.hidden ? 'Show' : 'Hide';
        hide.title = n.hidden ? 'Show this note to the class again' : 'Hide this note from the class (it’s kept)';
        hide.addEventListener('click', () => send({ t: 'wall', cmd: 'hide', note: n.id, on: !n.hidden }));
        const clear = root.createElement('button');
        clear.className = 's-small danger';
        clear.textContent = 'Clear';
        clear.hidden = !n.text && !n.ink;
        clear.addEventListener('click', () => { if (confirm(`Clear ${n.name ? n.name + '’s' : 'this'} note? Its words and drawing go.`)) send({ t: 'wall', cmd: 'clear', note: n.id }); });
        row.append(words, hide, clear);
        list.append(row);
      }
    }
    // Every wall in the whiteboard's board: a PDF of one, or two side by side (works with the class closed too)
    const wallsTicked = [];
    function renderBoardWalls(msg) {
      const list = msg.boardWalls || [];
      $('#sWallsBox').hidden = !list.length;
      for (let i = wallsTicked.length - 1; i >= 0; i--) if (!list.some((w) => w.id === wallsTicked[i])) wallsTicked.splice(i, 1);
      const box = $('#sWallsList');
      box.textContent = '';
      for (const w of list) {
        const row = root.createElement('label');
        row.className = 's-person';
        const tick = root.createElement('input');
        tick.type = 'checkbox';
        tick.checked = wallsTicked.includes(w.id);
        tick.title = 'Tick two walls to compare them';
        tick.addEventListener('change', () => {
          const at = wallsTicked.indexOf(w.id);
          if (tick.checked && at < 0) { wallsTicked.push(w.id); if (wallsTicked.length > 2) wallsTicked.shift(); }
          if (!tick.checked && at >= 0) wallsTicked.splice(at, 1);
          renderBoardWalls(students || msg);
        });
        const words = root.createElement('div');
        words.className = 's-words';
        const what = root.createElement('b');
        const made = w.made ? new Date(w.made) : null;
        what.textContent = [w.cls, made ? made.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : 'Class wall'].filter(Boolean).join(' · ') + ` · page ${w.page}` + (w.here ? ' (on the board now)' : '');
        const said = root.createElement('span');
        said.textContent = `${w.written} of ${w.notes} wrote or drew`;
        words.append(what, said);
        const pdf = root.createElement('button');
        pdf.className = 's-small';
        pdf.textContent = 'PDF';
        pdf.title = 'This wall as a PDF: a picture of it, and each student’s note';
        pdf.addEventListener('click', (e) => { e.preventDefault(); if (!connected()) { notice('Not connected to the PC.'); return; } send({ t: 'wallReport', ids: [w.id], names: $('#sWallsNames').checked }); });
        row.append(tick, words, pdf);
        box.append(row);
      }
      $('#sWallsCompare').disabled = wallsTicked.length !== 2;
      $('#sWallsCompare').textContent = wallsTicked.length === 2 ? 'Compare the two ticked (PDF)' : 'Tick two walls to compare them';
    }
    $('#sWallsCompare').addEventListener('click', () => {
      if (wallsTicked.length !== 2) return;
      if (!connected()) { notice('Not connected to the PC.'); return; }
      // Oldest first: the start of the unit, then later
      const list = (students && students.boardWalls) || [];
      const ids = [...wallsTicked].sort((a, b) => { const A = list.find((w) => w.id === a), B = list.find((w) => w.id === b); return String(A && A.made || '').localeCompare(String(B && B.made || '')) || (A ? A.page : 0) - (B ? B.page : 0); });
      send({ t: 'wallReport', ids, names: $('#sWallsNames').checked });
    });
    for (const b of $$('#sWallMakes [data-layout]')) b.addEventListener('click', () => send({ t: 'wall', cmd: 'make', layout: b.dataset.layout }));
    $('#sWallWriting').addEventListener('change', (e) => send({ t: 'wall', cmd: 'writing', on: e.target.checked }));
    $('#sWallNames').addEventListener('change', (e) => send({ t: 'wall', cmd: 'names', on: e.target.checked }));

    $('#sTeamBoards').addEventListener('click', () => {
      if (students.teamBoards && !confirm('End team boards? Every student goes back to their own board.')) return;
      send({ t: 'teamBoards', on: !students.teamBoards });
    });

    // --- poll: the teacher asks, every student answers with big buttons (A–B up to A–E, True/False, Yes/No), draws,
    // or types a number or a short answer ---
    let poll = null, pollAt = 0, pollTick = 0, typedHere = 0; // typedHere: a short-answer poll's answers opened on the whiteboard (its id)
    let spotPick = []; // typed answers starred to show big (choice numbers, in order): the PC keeps them (poll.starred)
    // Multiple choice: A–B up to A–H
    const MC_LETTERS = 'ABCDEFGH', MC_MAX = MC_LETTERS.length;
    // Pick all that fit (multi): an answer, and the correct answer, is a set: one bit per choice (A = 1, B = 2, C = 4…)
    const picks = (kind, set, i) => (kind === 'multi' ? set > 0 && ((set >> i) & 1) === 1 : set === i);
    const lettersIn = (set, n = MC_MAX) => [...MC_LETTERS.slice(0, n)].filter((_, i) => set > 0 && ((set >> i) & 1) === 1).join(', ');
    // The PC's Shuffle by default (Settings → Polls): new polls start with it; each poll can still change it
    let pcPollShuffle = false, setupShuffle = null;
    const pollWhatOf = (q) => (q.kind === 'cloud' ? '☁️ Word cloud' : q.kind === 'fist' ? '✊ Fist to Five' : q.kind === 'multi' ? `☑️ A–${MC_LETTERS[Math.max(2, Math.min(MC_MAX, q.count || 4)) - 1]}, pick all that fit` : q.kind === 'draw' ? '✏️ Draw' : q.kind === 'num' ? '🔢 Number' : q.kind === 'text' ? '✍️ Short answer' : q.kind === 'long' ? '📝 Long answer' : q.kind === 'tf' ? 'True / False' : q.kind === 'yn' ? 'Yes / No' : `A–${MC_LETTERS[Math.max(2, Math.min(MC_MAX, q.count || 4)) - 1]}`);
    const pollStartMsg = (q, extra) => ({ t: 'pollStart', pcSound: prefs.pcSound, kind: q.kind, count: q.count || 4, seconds: q.seconds || 0, question: q.question || '', answers: q.answers || [], correct: q.correct ?? -1, answer: q.answer || '', shuffle: !!q.shuffle, board: prefs.pollOnBoard !== false, background: q.kind === 'draw' && q.bg !== false, ...(q.qid ? { qid: q.qid } : {}), ...extra });
    // (A choice saved before Multiple choice, '2'…'5', is multiple choice with that many.)
    const pollKind = () => (!prefs.pollKind || /^\d$/.test(prefs.pollKind) ? 'mc' : prefs.pollKind);
    const pollCount = () => Math.max(2, Math.min(MC_MAX, prefs.pollCount || (/^\d$/.test(prefs.pollKind || '') ? Number(prefs.pollKind) : 4)));
    // The poll editor: the same screen asks a poll now (Start now) or keeps it on a whiteboard page for the lesson
    // (Save to this page). Opened from Home's cards, Prepared polls (Edit, Add a poll) or the Poll tab itself.
    let editorOpen = false, editorFrom = 'poll', pEdit = null; // pEdit: a prepared poll being changed {page, pageQ, qid, where}
    let setupSecs = null, setupBg = null, setupWords = [], wordsKey = '', kindOpen = false;
    const pollSecs = () => (setupSecs != null ? setupSecs : prefs.pollSecs === undefined ? 0 : prefs.pollSecs);
    const KIND_NAMES = { mc: 'Multiple choice', multi: '☑️ Pick all that fit', tf: 'True / False', yn: 'Yes / No', draw: '✏️ Draw', num: '🔢 Number', text: '✍️ Short answer', long: '📝 Long answer', cloud: '☁️ Word cloud', fist: '✊ Fist to Five' };
    const pollOnNow = () => { try { return !!poll; } catch { return false; } }; // (before the first news: none)
    const setupTyped = (k) => k === 'num' || k === 'text' || k === 'long' || k === 'cloud';
    function readWords() { [...$('#pWords').querySelectorAll('input')].forEach((inp, i) => { setupWords[i] = inp.value; }); }
    /** Words for each letter (multiple choice), optional: kept while the number of choices changes. */
    function renderWords() {
      const k = pollKind(), lettered = k === 'mc' || k === 'multi';
      const key = lettered ? `${k}:${pollCount()}` : '';
      if (key === wordsKey) return;
      readWords();
      wordsKey = key;
      const box = $('#pWords');
      box.textContent = '';
      if (!lettered) return;
      for (let i = 0; i < pollCount(); i++) {
        const row = root.createElement('label');
        row.className = 'p-word';
        row.innerHTML = '<b></b><input class="p-text" maxlength="80" autocomplete="off" enterkeyhint="next">';
        row.querySelector('b').textContent = MC_LETTERS[i];
        const inp = row.querySelector('input');
        inp.value = setupWords[i] || '';
        inp.placeholder = `Words for ${MC_LETTERS[i]} (optional)`;
        inp.setAttribute('aria-label', `Words for answer ${MC_LETTERS[i]}`);
        inp.addEventListener('input', () => { setupWords[i] = inp.value; renderPreview(); });
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const next = box.querySelectorAll('input')[i + 1]; if (next) next.focus(); else inp.blur(); } });
        box.appendChild(row);
      }
    }
    /** What students will see: their buttons (or the box they type in). */
    function renderPreview() {
      const k = pollKind();
      const items = k === 'mc' || k === 'multi' ? [...MC_LETTERS.slice(0, pollCount())].map((l, i) => ((setupWords[i] || '').trim() ? `${l}: ${setupWords[i].trim()}` : l))
        : k === 'tf' ? ['True', 'False'] : k === 'yn' ? ['Yes', 'No'] : k === 'fist' ? [5, 4, 3, 2, 1, 0].map((n) => `${FIST_HANDS[n]} ${n}`)
        : k === 'draw' ? ['A pad to draw on'] : k === 'num' ? ['A box to type a number'] : k === 'cloud' ? ['A box for a word or two'] : ['A box to type their answer'];
      const box = $('#pPreviewChoices');
      box.textContent = '';
      for (const t of items) { const c = root.createElement('span'); c.textContent = t; box.appendChild(c); }
    }
    /** The poll as it's set up here: what Start now asks, and what Save keeps on the page (as the 📊 Poll editor does). */
    function setupSpec() {
      readWords();
      const k = pollKind(), lettered = k === 'mc' || k === 'multi';
      const words = lettered ? setupWords.slice(0, pollCount()).map((w) => String(w || '').trim().slice(0, 80)) : [];
      const noRight = k === 'draw' || k === 'fist' || setupTyped(k);
      return {
        kind: k === 'mc' ? 'letters' : k, count: lettered ? pollCount() : k === 'tf' || k === 'yn' ? 2 : 0,
        question: $('#pQuestion').value.trim().slice(0, 200), answers: words.some((w) => w) ? words : [],
        correct: noRight ? -1 : setupRight, answer: setupTyped(k) && k !== 'cloud' ? $('#pRightText').value.trim().slice(0, 60) : '',
        seconds: pollSecs(), shuffle: lettered && !!(setupShuffle ?? pcPollShuffle),
        ...(k === 'draw' ? { bg: $('#pBg').checked } : {}),
      };
    }
    /** Open the editor: blank (a kind from Home, or Add a poll to this page) or with a prepared poll in it (Edit). */
    function openPollEdit(o = {}) {
      editorOpen = true;
      editorFrom = o.from || 'poll';
      const spec = o.spec || null;
      pEdit = spec ? { page: o.page, pageQ: o.pageQ || 0, qid: spec.qid || '', where: o.where || `Page ${o.page + 1}` } : null;
      const kind = spec ? (spec.kind === 'letters' ? 'mc' : spec.kind) : o.kind || pollKind();
      prefs.pollKind = kind;
      if (spec && (kind === 'mc' || kind === 'multi')) prefs.pollCount = Math.max(2, Math.min(MC_MAX, spec.count || 4));
      savePrefs();
      kindOpen = false;
      $('#pQuestion').value = spec ? spec.question || '' : '';
      fitQuestion();
      $('#pWords').textContent = '';
      setupWords = spec && Array.isArray(spec.answers) ? spec.answers.slice() : [];
      wordsKey = '';
      setupRight = spec && Number.isInteger(spec.correct) ? spec.correct : -1;
      $('#pRightText').value = spec ? spec.answer || '' : '';
      setupSecs = spec ? spec.seconds || 0 : null;
      setupShuffle = spec ? !!spec.shuffle : null;
      setupBg = spec && kind === 'draw' ? spec.bg !== false : null;
      if (spec) $('#pMoreOpts').open = setupRight >= 0 || !!spec.answer || !!spec.shuffle;
      showTab('poll');
      if (lastPollMsg) renderPoll(lastPollMsg); else { $('#pSetup').hidden = false; $('#pNoClass').hidden = true; renderPollSetup(); }
      if (!('ontouchstart' in window)) $('#pQuestion').focus();
    }
    /** Back to how it was: an empty editor (the Poll tab's own, when there's no poll). */
    function closePollEdit() {
      editorOpen = false;
      pEdit = null;
      setupSecs = null; setupBg = null; setupShuffle = null; setupRight = -1; setupWords = []; wordsKey = '';
      $('#pQuestion').value = ''; fitQuestion(); $('#pRightText').value = ''; $('#pWords').textContent = '';
      if (lastPollMsg) renderPoll(lastPollMsg); else renderPollSetup();
      renderHead();
      renderWidth();
    }
    function renderPollSetup() {
      for (const b of $$('#pKind button')) { const on = b.dataset.pkind === pollKind(); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
      for (const b of $$('#pTime button')) { const on = Number(b.dataset.psecs) === pollSecs(); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
      // A time typed in (not one of the buttons) shows in the boxes; picking a button empties them
      if (!$('#pMin').matches(':focus') && !$('#pSec').matches(':focus')) {
        const custom = !$$('#pTime button').some((b) => Number(b.dataset.psecs) === pollSecs());
        $('#pMin').value = custom ? Math.floor(pollSecs() / 60) : '';
        $('#pSec').value = custom ? String(pollSecs() % 60).padStart(2, '0') : '';
      }
      const lettered = pollKind() === 'mc' || pollKind() === 'multi';
      $('#pShuffleRow').hidden = !lettered;
      $('#pCountRow').hidden = !lettered;
      $('#pCountText').textContent = `A–${MC_LETTERS[pollCount() - 1]}`;
      $('#pFewer').disabled = pollCount() <= 2;
      $('#pMoreChoices').disabled = pollCount() >= MC_MAX;
      $('#pBgRow').hidden = pollKind() !== 'draw';
      $('#pBg').checked = setupBg != null ? setupBg : prefs.pollBg !== false;
      // The kind: a tag (picked on Home), Change shows them all
      $('#pKindTag').textContent = KIND_NAMES[pollKind()] || 'Multiple choice';
      $('#pKind').hidden = !kindOpen;
      $('#pKindChange').textContent = kindOpen ? 'Done' : 'Change';
      $('#pAnsBox').hidden = !lettered;
      renderWords();
      renderPreview();
      // Start now, or keep it for the lesson; which is the main one depends on where it was opened from
      const saveFirst = !!pEdit || editorFrom === 'prep';
      const live = pollOnNow(), open = !!(students && students.open);
      $('#pSetup').classList.toggle('editing', editorOpen);
      $('#tabPoll').classList.toggle('editor-on', editorOpen);
      $('#pEditTag').hidden = !pEdit;
      $('#pEditTag').textContent = pEdit ? `Editing ${pEdit.where}` : '';
      $('#pSaveTo').textContent = pEdit ? `Save to ${pEdit.where}` : 'Save to this page';
      $('#pSaveTo').classList.toggle('secondary', !saveFirst);
      $('#pStart').classList.toggle('secondary', saveFirst);
      $('#pGoNote').textContent = !open ? 'Open the class to start it now, or save it on the page for the lesson.' : live ? 'A poll is on now: save this one for later, or start it when that one is finished.' : saveFirst ? 'Saved polls are ready on their page: one tap starts them in the lesson.' : '';
      $('#pEditCancel').hidden = !editorOpen;
      const extras = [setupRight >= 0 || ($('#pRightText').value.trim() && setupTyped(pollKind())) ? 'correct answer set' : '', (setupShuffle ?? pcPollShuffle) && lettered ? 'shuffled' : ''].filter(Boolean);
      $('#pMoreSum').textContent = 'More options' + (extras.length ? ` · ${extras.join(', ')}` : '');
      renderSetupRight();
      $('#pShuffle').checked = setupShuffle ?? pcPollShuffle;
      $('#pShuffleDef').checked = pcPollShuffle;
      $('#pOnBoard').checked = prefs.pollOnBoard !== false;
    }
    // A poll on the fly: its correct answer, picked before Start (optional; students see it only once it's shown)
    let setupRight = -1;
    const setupChoices = () => { const k = pollKind(); return k === 'mc' || k === 'multi' ? [...MC_LETTERS.slice(0, pollCount())] : k === 'tf' ? ['True', 'False'] : k === 'yn' ? ['Yes', 'No'] : []; };
    function renderSetupRight() {
      const k = pollKind(), typed = k === 'num' || k === 'text' || k === 'long';
      const choices = setupChoices();
      $('#pKindNote').hidden = k !== 'cloud' && k !== 'fist';
      $('#pKindNote').textContent = k === 'cloud' ? 'Students type a word or a few. Show results makes a word cloud of them, the most given biggest. Hide keeps a word out of it.'
        : k === 'fist' ? 'Students tap how well they understand: ✊ 0 (I don’t get it yet) to 🖐️ 5 (I could teach it). The results show how many chose each, and the average.' : '';
      const multi = k === 'multi';
      $('#pRightLabel').textContent = multi ? 'Correct answers (optional: tap each right one)' : 'Correct answer (optional)';
      if (multi ? setupRight >= (1 << choices.length) : setupRight >= choices.length) setupRight = -1;
      $('#pRightBox').hidden = k === 'draw' || k === 'cloud' || k === 'fist'; // (nothing to get right)
      $('#pRight').hidden = typed;
      $('#pRightText').hidden = !typed;
      $('#pRightText').inputMode = k === 'num' ? 'decimal' : 'text';
      $('#pRightText').placeholder = k === 'num' ? 'The number, or leave it empty' : 'The answer, or leave it empty';
      const box = $('#pRight');
      box.textContent = '';
      choices.forEach((label, i) => {
        const b = root.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.setAttribute('role', multi ? 'checkbox' : 'radio');
        b.classList.toggle('on', picks(k, setupRight, i));
        b.setAttribute('aria-checked', String(picks(k, setupRight, i)));
        if (label.length > 1) b.style.gridColumn = 'span 2';
        b.addEventListener('click', () => {
          if (multi) { const set = (setupRight > 0 ? setupRight : 0) ^ (1 << i); setupRight = set || -1; } // (tap each right one)
          else setupRight = i === setupRight ? -1 : i;
          renderSetupRight();
        });
        box.appendChild(b);
      });
    }
    let pagePoll = null;
    function renderPagePoll(msg) {
      pagePoll = msg.open && msg.pagePoll ? msg.pagePoll : null;
      $('#pPageBox').hidden = !pagePoll;
      if (!pagePoll) return;
      const q = pagePoll;
      const what = pollWhatOf(q);
      $('#pPageStart').textContent = q.of > 1 ? `Start question ${(q.pageQ || 0) + 1} of ${q.of}` : 'Start this page’s poll';
      $('#pPageQ').textContent = (q.of > 1 ? `Question ${(q.pageQ || 0) + 1} of ${q.of} · ` : '') + (q.question ? `“${q.question}” · ` : '') + what + (q.seconds ? ` · ${fmtTime(q.seconds * 1000)}` : '') + (q.shuffle ? ' · shuffled' : '');
    }
    function pollLeft() { return poll && poll.leftMs != null ? Math.max(0, poll.leftMs - (performance.now() - pollAt)) : null; }
    function tickPoll() {
      const left = pollLeft();
      const clock = $('#pClock');
      clock.textContent = poll && poll.open && left != null ? fmtTime(left) : '';
      clock.classList.toggle('soon', left != null && left <= 10000);
    }
    // Lesson so far: every closed poll summed up, live (formative assessment without exporting). Names only in Each
    // student, which on the whiteboard (the class can see it) stays folded until opened.
    let lesson = null;
    // Lesson so far: a past poll opens (tap it) to its question, its choices with their words, the answers and who gave
    // each (names on the teacher's own iPad or iPhone, not on the whiteboard the class can see)
    const openPast = new Set();
    function pastPoll(p) {
      const box = root.createElement('div');
      box.className = 'p-past';
      const q = root.createElement('p');
      q.className = 'p-past-q';
      q.textContent = p.question || `Poll ${p.no} · ${p.what} (no question typed)`;
      box.appendChild(q);
      const typed = ['Short answer', 'Long answer', 'Number'].includes(p.what);
      const most = Math.max(1, p.answered || 0);
      p.choices.forEach((c, i) => {
        const words = !typed && p.texts && p.texts[i] ? p.texts[i] : '';
        const row = root.createElement('div');
        const right = p.multi ? (p.correctSet || []).includes(i) : i === p.correct;
        row.className = 'p-past-row' + (right ? ' right' : '');
        row.innerHTML = '<b></b><div class="p-track"><div class="p-fill"></div></div><span class="p-num"></span>';
        row.querySelector('b').textContent = (words ? `${c}: ${words}` : c) + (right ? ' ✓' : '');
        row.querySelector('.p-fill').style.width = `${((p.counts[i] || 0) / most) * 100}%`;
        row.querySelector('.p-num').textContent = String(p.counts[i] || 0);
        box.appendChild(row);
        const names = opts.self !== 'board' && p.who ? p.who[i] || [] : [];
        if (names.length) {
          const w = root.createElement('p');
          w.className = 'p-past-who';
          w.textContent = names.join(', ');
          box.appendChild(w);
        }
      });
      const foot = root.createElement('p');
      foot.className = 'note';
      foot.textContent = `${p.answered} of ${p.total} answered` + (p.at ? ` · asked at ${p.at}` : '') + (p.earlier ? ' (earlier today)' : '');
      box.appendChild(foot);
      return box;
    }
    function renderPollHistory(msg) {
      lesson = msg.open ? msg.lesson || null : null;
      $('#pHistBox').hidden = !lesson;
      if (!lesson) return;
      const n = lesson.polls.length;
      $('#pHistTitle').textContent = `Lesson so far: ${n} poll${n === 1 ? '' : 's'}`;
      const cards = $('#pLessonCards');
      cards.innerHTML = '<div class="p-card"><b></b>polls</div><div class="p-card"><b></b>answered</div><div class="p-card"><b></b>correct</div>';
      cards.children[0].firstChild.textContent = n;
      cards.children[1].firstChild.textContent = `${lesson.answeredAvg}%`;
      cards.children[2].firstChild.textContent = lesson.correctAvg != null ? `${lesson.correctAvg}%` : '–';
      cards.children[2].classList.toggle('ok', lesson.correctAvg != null);
      const list = $('#pHist');
      list.textContent = '';
      for (const p of lesson.polls) {
        const row = root.createElement('div');
        row.className = 'p-hrow';
        row.innerHTML = '<span class="p-hname" role="button" tabindex="0"></span><span class="p-flag"></span>';
        const opened = openPast.has(p.no);
        row.firstChild.textContent = `${opened ? '▾' : '▸'} ${p.no} · ${p.question || p.what}`;
        row.firstChild.title = opened ? 'Tap to fold it' : 'Tap to see its question, answers and who chose what';
        const flip = () => { if (openPast.has(p.no)) openPast.delete(p.no); else openPast.add(p.no); renderPollHistory(lastPollMsg); };
        row.firstChild.addEventListener('click', flip);
        row.firstChild.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
        // This one poll's results on the whiteboard again (after it was finished), big
        const one = lesson.shown && lesson.only === p.no;
        const sh = root.createElement('button');
        sh.className = 'p-hshow' + (one ? ' on' : '');
        sh.textContent = one ? 'Showing' : 'Show';
        sh.title = one ? 'On the whiteboard: tap to take it off' : 'Show this poll’s results on the whiteboard (no names)';
        sh.addEventListener('click', () => send({ t: 'lessonShow', on: !one, only: one ? 0 : p.no, answers: !!lesson.answers }));
        row.appendChild(sh);
        const flag = row.lastChild;
        if (p.percent == null) flag.textContent = `${p.answered} answered`;
        else {
          flag.textContent = `${p.percent}%` + (p.flag === 'reteach' ? ` · Reteach?${p.wrong ? ` (most chose ${p.wrong})` : ''}` : p.flag === 'gotit' ? ' · Got it' : '');
          if (p.flag) flag.classList.add(p.flag);
        }
        list.appendChild(row);
        if (opened) list.appendChild(pastPoll(p));
      }
      const again = lesson.again || [];
      $('#pAgain').hidden = !again.length;
      $('#pAgain').textContent = `Might need another look: ${again.join(', ')}`;
      // On the whiteboard the names in Might need another look stay folded too.
      if (opts.self === 'board') $('#pAgain').hidden = true;
      $('#pEachSum').textContent = opts.self === 'board' ? 'Each student (the class can see this screen)' : 'Each student';
      const each = $('#pEach');
      each.textContent = '';
      if (opts.self === 'board' && again.length) {
        const a = root.createElement('p');
        a.className = 'p-again';
        a.textContent = `Might need another look: ${again.join(', ')}`;
        each.appendChild(a);
      }
      for (const s of lesson.students || []) {
        const row = root.createElement('div');
        row.className = 'p-each' + (lesson.marked && s.right * 2 < lesson.marked ? ' low' : '');
        row.innerHTML = '<span></span><span></span>';
        row.firstChild.textContent = s.name;
        row.lastChild.textContent = lesson.marked ? `${s.right} / ${lesson.marked} right` : `${s.answered} answered`;
        each.appendChild(row);
      }
      $('#pLessonShow').textContent = lesson.shown && !lesson.only ? 'Hide from the class' : lesson.shown ? 'Show every poll' : 'Show the class';
      $('#pLessonShow').classList.toggle('on', !!lesson.shown && !lesson.only);
      showScroll($('#pLessonScroll'), opts.self !== 'board' && !!lesson.shown);
      $('#pAnswersRow').hidden = !lesson.marked;
      $('#pLessonAnswers').checked = !!lesson.answers;
    }
    $('#pLessonShow').addEventListener('click', () => send({ t: 'lessonShow', on: !(lesson && lesson.shown && !lesson.only), answers: !!(lesson && lesson.shown && lesson.answers) }));
    $('#pLessonAnswers').addEventListener('change', (e) => send({ t: 'lessonShow', on: true, answers: e.target.checked, only: lesson ? lesson.only || 0 : 0 }));
    // The slider: drag it and the whiteboard's results glide along (sent a few times a second, and where it stops)
    for (const box of [$('#pScroll'), $('#pLessonScroll')]) {
      const r = box.querySelector('input');
      let last = 0, timer = 0;
      const tell = () => { last = performance.now(); timer = 0; send({ t: 'resultsScroll', pos: Number(r.value) / 1000 }); };
      r.addEventListener('input', () => { if (performance.now() - last > 70) tell(); else if (!timer) timer = setTimeout(tell, 70); });
      r.addEventListener('change', () => { clearTimeout(timer); tell(); });
    }
    /** Shown or not; back to the top each time it comes up (new results start at the top). */
    function showScroll(box, on) {
      if (on && box.hidden) box.querySelector('input').value = '0';
      box.hidden = !on;
    }

    // Polls in this board: every page's poll on the whiteboard (go to its page; during class, start it).
    // Polls in this board folds away (tap its title), remembered on this device
    $('#pBoardFold').open = prefs.boardPollsOpen !== false;
    $('#pBoardFold').addEventListener('toggle', () => { prefs.boardPollsOpen = $('#pBoardFold').open; savePrefs(); });
    function renderBoardPolls(msg) {
      // Pick up where the class left off (the whiteboard works out where): goes to that page, nothing more
      const resumeAt = msg.open && msg.boardResume ? msg.boardResume : null;
      $('#pResume').hidden = !resumeAt || !!(msg.poll && msg.poll.open);
      if (resumeAt) { $('#pResume').textContent = '↪ ' + resumeAt.label; $('#pResume').dataset.page = resumeAt.page; }
      // This class's kept results (on the PC, from lesson to lesson): a report of every day, or clear them
      const kept = msg.open && msg.hasList ? msg.kept || 0 : 0;
      $('#pKept').hidden = !msg.open || !msg.hasList || (!kept && !(msg.asked || []).length);
      $('#pKeptTitle').textContent = `Kept for ${msg.name || 'this class'}`;
      $('#pKeptNote').textContent = `${kept} earlier poll result${kept === 1 ? '' : 's'} ${keptWhere}, so ${msg.name || 'the class'} can pick up where it left off and one report can cover every day with this board. Kept until you clear them.`;
      if (!keptSure) { $('#pKeptClear').textContent = 'Clear…'; $('#pKeptClear').classList.remove('sure'); }
      const list = msg.boardPolls || [];
      const done = new Map();
      for (const p of (msg.open && msg.lesson && msg.lesson.polls) || []) if (p.page >= 0 && !p.self) done.set(`${p.page}:${p.pageQ || 0}`, p);
      const asked = (q) => done.has(`${q.page}:${q.pageQ || 0}`) || !!(q.qid && msg.open && (msg.asked || []).includes(q.qid));
      // The next one for this class: from where it left off (the whiteboard works that out), else the first not asked yet
      const from = resumeAt ? list.findIndex((q) => q.page >= resumeAt.page) : 0;
      const next = [...list.slice(Math.max(0, from)), ...list.slice(0, Math.max(0, from))].find((q) => !asked(q)) || null;
      const answered = list.filter(asked).length;
      renderLesson(msg, list, next, answered);
      $('#pToPrep').hidden = !list.length;
      $('#pToPrep').textContent = `📋 Prepared polls (${list.length}) ›`;
      $('#prEmpty').hidden = !!list.length;
      $('#prSummary').textContent = !list.length ? '' : `In page order · ${list.length} poll${list.length === 1 ? '' : 's'}` + (msg.open ? ` · ${msg.name || 'this class'} has answered ${answered}` : '');
      $('#pBoardBox').hidden = !list.length;
      if (!list.length) return;
      $('#pBoardTitle').textContent = `Polls in this board (${list.length})`;
      const box = $('#pBoardList');
      box.textContent = '';
      const running = !!(msg.open && msg.poll && msg.poll.open);
      for (const q of list) {
        const row = root.createElement('div');
        row.className = 'p-brow' + (q === next && msg.open ? ' next' : '');
        row.setAttribute('role', 'button');
        row.tabIndex = 0;
        row.innerHTML = '<span class="p-pg"></span><span class="p-bq"><span></span><small></small></span>';
        row.querySelector('.p-pg').textContent = `Page ${q.page + 1}` + (q.of > 1 ? ` · Q${(q.pageQ || 0) + 1}` : '');
        row.querySelector('.p-bq span').textContent = q.question || '(question on the page)';
        const what = pollWhatOf(q);
        const right = (q.kind === 'num' || q.kind === 'text' || q.kind === 'long') ? (q.answer ? `${q.answer} correct` : '') : q.correct >= 0 ? `${q.kind === 'tf' ? ['True', 'False'][q.correct] : q.kind === 'yn' ? ['Yes', 'No'][q.correct] : q.kind === 'multi' ? lettersIn(q.correct) : MC_LETTERS[q.correct]} correct` : '';
        const small = row.querySelector('small');
        small.textContent = [what, right || (q.kind === 'cloud' || q.kind === 'fist' ? '' : 'no correct answer set'), q.seconds ? fmtTime(q.seconds * 1000) : '', q.shuffle ? 'shuffled' : ''].filter(Boolean).join(' · ');
        small.classList.toggle('warn', !right && (q.kind === 'letters' || q.kind === 'multi'));
        const result = done.get(`${q.page}:${q.pageQ || 0}`);
        if (!result && q.qid && msg.open && (msg.asked || []).includes(q.qid)) { // (asked on an earlier day)
          const a = root.createElement('span');
          a.className = 'p-asked';
          a.textContent = 'Asked before';
          row.querySelector('.p-bq').after(a);
        }
        if (q === next && msg.open && !result) {
          const n = root.createElement('span');
          n.className = 'p-next';
          n.textContent = 'Next';
          row.querySelector('.p-bq').after(n);
        }
        { // Edit: in Class tools' editor (the iPad too), saved back to its page and question
          const e = root.createElement('button');
          e.className = 'p-edit';
          e.textContent = 'Edit';
          const where = `Page ${q.page + 1}` + (q.of > 1 ? ` · Question ${(q.pageQ || 0) + 1}` : '');
          e.addEventListener('click', (ev) => { ev.stopPropagation(); send({ t: 'boardPollGo', page: q.page }); openPollEdit({ spec: q, page: q.page, pageQ: q.pageQ || 0, where, from: 'prep' }); });
          row.appendChild(e);
        }
        if (result) {
          const r = root.createElement('span');
          r.className = 'p-res' + (result.percent != null && result.percent >= 50 ? ' ok' : '');
          r.textContent = result.percent != null ? `✓ ${result.percent}%` : '✓ Done';
          row.appendChild(r);
        } else if (msg.open && !running) {
          const b = root.createElement('button');
          b.className = 'p-start';
          b.textContent = 'Start';
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            send({ t: 'boardPollGo', page: q.page });
            send(pollStartMsg(q, { page: q.page, pageQ: q.pageQ || 0 }));
          });
          row.appendChild(b);
        }
        const go = () => send({ t: 'boardPollGo', page: q.page });
        row.addEventListener('click', go);
        row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
        box.appendChild(row);
      }
    }
    /** Home's This lesson card: the board's prepared polls, and the next one for this class (one tap starts it). */
    let lessonNext = null;
    function renderLesson(msg, list, next, answered) {
      lessonNext = next;
      $('#hLesson').hidden = !list.length;
      $('#hlGo').disabled = !next;
      if (!list.length) return;
      const where = (q) => `Page ${q.page + 1}` + (q.of > 1 ? ` · Question ${(q.pageQ || 0) + 1}` : '');
      $('#hlEyebrow').textContent = `This lesson · ${list.length} prepared poll${list.length === 1 ? '' : 's'}` + (msg.open && answered ? ` · ${answered} asked` : '');
      $('#hlCount').textContent = String(list.length);
      const running = !!(msg.open && msg.poll);
      const selfPace = !!msg.open && msg.pace === 'own' && !msg.startBlank;
      if (!msg.open) $('#hlTitle').textContent = next ? `Starts with ${where(next)}` : 'Open the class to start them';
      else $('#hlTitle').textContent = next ? `Next for ${msg.name || 'this class'}: ${where(next)}` : `${msg.name || 'This class'} has answered them all`;
      $('#hlQ').textContent = next ? (next.question ? `“${next.question}”` : `${pollWhatOf(next)} (the question is on the page)`) : '';
      const start = $('#hlStart');
      start.hidden = msg.open && !next && !running;
      start.textContent = !msg.open ? 'Open the class' : running ? 'Go to the poll' : selfPace ? 'Their own pace: see Poll' : 'Start it';
      start.dataset.act = !msg.open ? 'open' : running || selfPace ? 'poll' : 'start';
    }
    $('#hlStart').addEventListener('click', () => {
      const act = $('#hlStart').dataset.act;
      if (act === 'open') { showTab('students'); return; }
      if (act === 'poll' || !lessonNext) { showTab('poll'); return; }
      unlockAudio();
      const q = lessonNext;
      send({ t: 'boardPollGo', page: q.page });
      send(pollStartMsg(q, { page: q.page, pageQ: q.pageQ || 0 }));
      showTab('poll');
    });
    $('#hlAll').addEventListener('click', () => showTab('prep'));
    // Wide while choosing or setting something up (Home, Prepared polls, making a poll: a few seconds), narrow on the
    // screens kept open while teaching (a poll going on, the timer, students), so the class still sees the board.
    function renderWidth() {
      let editing = false;
      try { editing = editorOpen; } catch { /* (not ready yet) */ }
      const wide = prefs.tab === 'home' || prefs.tab === 'prep' || prefs.tab === 'setup' || (prefs.tab === 'poll' && editing);
      const sheet = opts.body.parentElement;
      if (sheet) sheet.classList.toggle('c-wide', wide);
    }
    // The head: where you are, and back to Home (from the poll editor: as Cancel, back to where it was opened)
    function renderHead() {
      const t = prefs.tab;
      let editing = false, s = {};
      try { editing = editorOpen; s = students || {}; } catch { /* (the panel isn't ready yet) */ }
      $('#cBack').hidden = t === 'home';
      $('#cSetup').hidden = t === 'setup';
      $('#cTitle').textContent = t === 'home' ? 'What do you want to do?' : t === 'setup' ? 'Setup' : t === 'timer' ? 'Timer' : t === 'names' ? (setupListEdit ? (editingKind === 'list' ? 'List' : 'Class list') : 'Pick at random') : t === 'students' ? (s.open ? 'Students' : 'Open the class')
        : t === 'pages' ? 'Pages and pace' : t === 'teams' ? 'Teams' : t === 'wall' ? 'Class wall'
        : t === 'prep' ? 'Prepared polls' : editing ? (pEdit ? 'Edit the poll' : 'New poll') : 'Poll';
      $('#cSub').textContent = s.open ? `Class tools · ${s.name || 'Class'}` : 'Class tools';
    }
    $('#cBack').addEventListener('click', () => {
      if (prefs.tab === 'poll' && editorOpen) { $('#pEditCancel').click(); return; }
      if (prefs.tab === 'names' && setupListEdit) { if (!$('#nEditor').hidden) $('#nCancel').click(); setupListEdit = false; showTab('setup'); return; }
      showTab('home');
    });
    // Tapping the card's words: the whiteboard goes to that poll's page (to look first); Start it asks it
    $('#hlGo').addEventListener('click', () => { if (lessonNext) send({ t: 'boardPollGo', page: lessonNext.page }); });
    $('#prBack').addEventListener('click', () => showTab('home'));
    $('#pToPrep').addEventListener('click', () => showTab('prep'));

    function renderSelfPaced(msg, on) {
      const sp = on ? msg.selfPaced : null;
      $('#pSelfBox').hidden = !on;
      if (!on) return;
      if (!sp) {
        $('#pSelfTitle').textContent = 'Their own pace';
        $('#pSelfNote').textContent = 'Students are working through the pages. A page with a poll (📊 Poll for this page) is answered when they get to it. Switch to You lead to run a poll live.';
        $('#pSelfWho').hidden = true;
        return;
      }
      const done = sp.people.filter((p) => p.answered >= sp.polls).length;
      const stuck = sp.people.filter((p) => p.stuck != null).length;
      $('#pSelfTitle').textContent = `Their own pace: ${sp.polls} page poll${sp.polls === 1 ? '' : 's'}`;
      $('#pSelfNote').textContent = `${done} of ${sp.people.length} finished` + (stuck ? ` · ${stuck} on one page 5+ minutes` : '') + '. '
        + (sp.selfCheck ? 'Students see ✓ or the right answer as they lock in.' : 'Students can change answers until you switch back to You lead.')
        + ' Back to You lead ends these polls; their results join Lesson so far.';
      $('#pSelfWho').hidden = false;
      const board = opts.self === 'board';
      $('#pSelfSum').textContent = board ? 'Each student (the class can see this screen)' : 'Each student';
      if (!board && !$('#pSelfWho').dataset.touched) $('#pSelfWho').open = true;
      const grid = $('#pSelfGrid');
      grid.innerHTML = '<div class="p-self-row head"><span>Student</span><span>Page</span><span>Answered</span><span>Right</span></div>';
      for (const p of sp.people) {
        const row = root.createElement('div');
        row.className = 'p-self-row' + (p.connected ? '' : ' away');
        row.innerHTML = '<span class="p-self-name"></span><span></span><span class="p-self-bar"><i></i><small></small></span><span></span>';
        row.children[0].textContent = p.name;
        if (p.stuck != null) row.children[0].append(Object.assign(root.createElement('em'), { className: 'p-self-flag', textContent: `⏱ ${p.stuck} min`, title: `${p.stuck} minutes on this page without answering its poll` }));
        row.children[1].textContent = p.page ?? '–';
        row.querySelector('.p-self-bar i').style.setProperty('--w', `${sp.polls ? (p.answered / sp.polls) * 100 : 0}%`);
        row.querySelector('.p-self-bar small').textContent = `${p.answered}/${sp.polls}`;
        row.children[3].textContent = sp.marked ? String(p.right) : '–';
        grid.appendChild(row);
      }
    }
    let lastPollMsg = null;
    /** Typed answers picked to show big: how many, names or not, Show big and Stop showing. */
    function renderSpotBox(on) {
      $('#pSpotBox').hidden = !on;
      if (!on) return;
      const showing = !!(poll.spot && poll.spot.items && poll.spot.items.length);
      const same = showing && JSON.stringify(poll.spotIds || []) === JSON.stringify(spotPick) && !!poll.spot.named === $('#pSpotNames').checked;
      $('#pSpotNote').textContent = poll.open
        ? (spotPick.length ? `${spotPick.length} starred. Close the poll, then Show big puts ${spotPick.length === 1 ? 'it' : 'them side by side'} on the whiteboard and every student’s screen.`
          : 'Star (☆) up to 4 answers as they come in, here or on the student boards. Once you close the poll, Show big shows them to the class.')
        : spotPick.length
          ? `${spotPick.length} starred: Show big puts ${spotPick.length === 1 ? 'it' : 'them side by side'} on the whiteboard and every student’s screen.`
          : 'Tap ☆ beside up to 4 answers to show them big, side by side, on the whiteboard and students’ screens (to talk about one, or compare a few).';
      $('#pSpotShow').disabled = !spotPick.length || same || !!poll.open;
      $('#pSpotShow').textContent = showing && !same && spotPick.length ? 'Show these instead' : 'Show big';
      $('#pSpotStop').hidden = !showing;
    }
    function renderPoll(msg) {
      lastPollMsg = msg;
      renderPollHistory(msg);
      renderBoardPolls(msg);
      renderPagePoll(msg);
      poll = msg.open ? msg.poll || null : null;
      pollAt = performance.now();
      spotPick = poll && Array.isArray(poll.starred) ? poll.starred.filter((i) => i >= 0 && i < poll.choices.length && !(poll.hidden || []).includes(i)) : [];
      $('#pNoClass').hidden = !!msg.open || editorOpen;
      // Their own pace: each page's poll is answered as students get to it (no live poll meanwhile)
      const selfPace = !!msg.open && msg.pace === 'own' && !msg.startBlank;
      renderSelfPaced(msg, selfPace);
      if (editorOpen) $('#pSelfBox').hidden = true;
      $('#pSetup').hidden = !editorOpen && (!msg.open || !!poll || selfPace);
      $('#pLive').hidden = !poll || editorOpen;
      const tabBtn = opts.tabs.querySelector('[data-ctab="poll"]');
      if (tabBtn) { tabBtn.textContent = 'Poll'; tabBtn.classList.toggle('news', !!(poll && poll.open)); } // (the count is in the Right now bar)
      clearInterval(pollTick);
      renderPollSetup();
      if (!poll) return;
      const draw = poll.kind === 'draw';
      const typed = poll.kind === 'num' || poll.kind === 'text' || poll.kind === 'long' || poll.kind === 'cloud';
      const multi = poll.kind === 'multi', fist = poll.kind === 'fist';
      const what = draw || typed || fist ? pollWhatOf(poll) : multi ? `${poll.choices[0]}–${poll.choices[poll.choices.length - 1]}, pick all that fit` : poll.kind === 'tf' ? 'True / False' : poll.kind === 'yn' ? 'Yes / No' : `${poll.choices[0]}–${poll.choices[poll.choices.length - 1]}`;
      // Typed answers: shown in the PC's order (numbers smallest first, words most given first), only those given
      const shownIds = typed && poll.order ? poll.order : fist ? poll.choices.map((_, i) => poll.choices.length - 1 - i) : poll.choices.map((_, i) => i); // (Fist to Five: 5 at the top)
      const hidden = new Set(poll.hidden || []);
      // A short-answer poll's words on the whiteboard (the class can see it): folded until the teacher opens them
      const folded = typed && (poll.kind === 'text' || poll.kind === 'long' || poll.kind === 'cloud') && opts.self === 'board' && typedHere !== poll.id;
      $('#pState').textContent = `Poll ${poll.no || ''} ${poll.open ? 'open' : 'closed'} · ${what}`.replace('  ', ' ');
      $('#pState').classList.toggle('open', !!poll.open);
      $('#pCount').textContent = `${poll.answered} of ${poll.total} answered` + (fist && poll.counts && PadClass.fistAverage(poll.counts) ? ` · average ${PadClass.fistAverage(poll.counts)}` : '');
      $('#pState').title = poll.question || '';
      // The question, in full, while it's open and after (the iPad can't see the whiteboard's banner)
      $('#pLiveQ').hidden = !poll.question;
      $('#pLiveQ').textContent = poll.question || '';
      $('#pCount').dataset.q = poll.question || '';
      const notLocked = poll.answered - poll.locked;
      $('#pSub').textContent = draw ? (poll.open ? `${poll.locked} locked in` : (poll.total - poll.locked ? `${poll.total - poll.locked} didn’t answer` : 'Everyone answered')) : poll.open
        ? `${poll.locked} locked in` + (notLocked ? ` · ${notLocked} picked, not locked in yet (it still counts)` : '')
        : (poll.total - poll.answered ? `${poll.total - poll.answered} didn’t answer` : 'Everyone answered');
      // The bars: on the teacher's own iPad or iPhone as answers come in; on the whiteboard only once it's closed.
      const bars = $('#pBars');
      bars.textContent = '';
      bars.classList.toggle('typed', typed);
      bars.classList.toggle('long', poll.kind === 'long'); // each answer in full, not bars
      if (poll.counts && folded && shownIds.length) {
        const b = root.createElement('button');
        b.className = 'p-reveal';
        b.textContent = `Show the ${shownIds.length} answer${shownIds.length === 1 ? '' : 's'} here (the class can see this screen)`;
        b.addEventListener('click', () => { typedHere = poll.id; renderPoll(lastPollMsg); });
        bars.appendChild(b);
      } else if (poll.counts) {
        const most = Math.max(1, poll.answered);
        for (const i of shownIds) {
          const label = poll.choices[i];
          const n = poll.counts[i] || 0;
          const row = root.createElement('div');
          // ✓ on the whiteboard (the class can see it) only once it's shown; the teacher's own screen always has it
          const tick = picks(poll.kind, poll.correct, i) && (opts.self !== 'board' || poll.correctShown);
          row.className = 'p-bar' + (tick ? ' right' : '') + (hidden.has(i) ? ' hid' : '');
          row.innerHTML = '<b></b><div class="p-track"><div class="p-fill"></div></div><span class="p-num"></span>';
          // A choice with words (A: Whale): the words with it, across the row
          const words = !typed && !draw && Array.isArray(poll.texts) ? poll.texts[i] : '';
          if (words) row.classList.add('worded');
          row.querySelector('b').textContent = (fist ? `${FIST_HANDS[i] || ''} ` : '') + (words ? `${label}: ${words}` : label) + (tick ? ' ✓' : '');
          row.querySelector('.p-fill').style.width = `${(n / most) * 100}%`;
          row.querySelector('.p-num').innerHTML = `${n} <small>${poll.answered ? Math.round((n / poll.answered) * 100) : 0}%</small>`;
          if (typed && (!poll.open || opts.self !== 'board')) {
            // Hide an answer from the class (the results on the whiteboard and Chromebooks); tap again to show it.
            // While it's open too (on the teacher's own iPad or iPhone): read them as they come in, pick then.
            const h = root.createElement('button');
            h.className = 'p-hide' + (hidden.has(i) ? ' on' : '');
            h.textContent = hidden.has(i) ? 'Hidden' : 'Hide';
            h.title = hidden.has(i) ? 'Hidden from the class: tap to show it with the results' : 'Hide this answer from the class when you show the results';
            h.addEventListener('click', () => send({ t: 'pollHide', choice: i, on: !hidden.has(i) }));
            row.appendChild(h);
            // Pick it to show big (1 to 4, side by side) on the whiteboard and students' screens
            const at = spotPick.indexOf(i);
            const pk = root.createElement('button');
            pk.className = 'p-pick' + (at >= 0 ? ' on' : '');
            pk.textContent = at >= 0 ? `★ ${at + 1}` : '☆';
            pk.setAttribute('aria-label', at >= 0 ? `Starred ${at + 1}: tap to unstar` : 'Star to show big');
            pk.disabled = hidden.has(i);
            pk.title = 'Star up to 4 answers, then Show big';
            pk.addEventListener('click', () => {
              if (at < 0 && spotPick.length >= 4) { notice('Up to 4 answers at a time: tap a starred one to take it off.'); return; }
              send({ t: 'pollStar', choice: i, on: at < 0 }); // (the PC keeps the stars: the student boards show them too)
            });
            row.appendChild(pk);
          }
          bars.appendChild(row);
        }
      }
      $('#pNote').textContent = poll.open
        ? (opts.self === 'board'
          ? 'The answers stay hidden on this screen, which the class can see, until you close the poll. Your iPad or iPhone shows them as they come in.'
          : 'Only you see these bars. Students see the results when you close the poll and tap Show results.')
        : (poll.shown ? 'The results are on the whiteboard and every Chromebook (no names).' + (typed ? ' Hide takes an answer off them.' : '') + (poll.correct >= 0 && !poll.correctShown ? ' The correct answer stays hidden until you tap Show the correct answer.' : '')
          : (poll.kind === 'cloud' ? 'Show results puts these words on the whiteboard and every Chromebook as a word cloud, without names.' : 'Show results puts these bars on the whiteboard and every Chromebook, without names.') + (typed ? ' Hide any answer you don’t want shown first.' : ''))
          + ' Finish the poll takes it off the whiteboard and students’ screens.';
      renderSpotBox(typed && !folded && (!poll.open || opts.self !== 'board'));
      showScroll($('#pScroll'), opts.self !== 'board' && !poll.open && !!(poll.shown || poll.spot));
      $('#pOpenActs').hidden = !poll.open;
      $('#pDoneActs').hidden = !!poll.open;
      // The question on the whiteboard (the class sees it there): hide or show it while the poll is open
      const hasWords = !!poll.question || (Array.isArray(poll.texts) && poll.texts.some((t) => t));
      $('#pOnBoardLive').hidden = !poll.open || !hasWords;
      $('#pOnBoardLive').textContent = poll.onBoard !== false ? 'Hide the question on the whiteboard' : 'Show the question on the whiteboard';
      $('#pOnBoardLive').classList.toggle('on', poll.onBoard === false);
      renderDrawings(); // a draw poll: the gallery instead of bars, correct answers and results
      if (draw) { $('#pNote').textContent = ''; $('#pShow').hidden = true; $('#pReveal').hidden = true; $('#pWhoBox').hidden = true; $('#pCorrectBox').hidden = true; tickPoll(); if (poll.open && poll.leftMs != null) pollTick = setInterval(tickPoll, 250); return; }
      $('#pShow').hidden = false;
      // The correct answer: once it's closed (tap it again for none). Shown in green with the results.
      $('#pCorrectBox').hidden = !!poll.open || fist || poll.kind === 'cloud'; // (nothing to get right)
      $('#pCorrectLabel').textContent = multi ? 'Correct answers (optional: tap each right one)' : 'Correct answer (optional)';
      const correct = $('#pCorrect');
      correct.className = 'p-kinds p-correct';
      correct.textContent = '';
      if (folded) $('#pCorrectBox').hidden = true;
      for (const i of shownIds) {
        const label = poll.choices[i];
        const b = root.createElement('button');
        b.textContent = label;
        b.setAttribute('role', multi ? 'checkbox' : 'radio');
        b.classList.toggle('on', picks(poll.kind, poll.correct, i));
        b.setAttribute('aria-checked', String(picks(poll.kind, poll.correct, i)));
        if (label.length > 1) b.style.gridColumn = 'span 2';
        // (pick all that fit: tap each right one; the answer is right when it's exactly those)
        b.addEventListener('click', () => send({ t: 'pollCorrect', choice: multi ? (((poll.correct > 0 ? poll.correct : 0) ^ (1 << i)) || -1) : i === poll.correct ? -1 : i }));
        correct.appendChild(b);
      }
      $('#pShow').textContent = poll.shown ? 'Hide results' : 'Show results';
      // The correct answer waits for its own tap, after the results (even a prepared one): talk about the results first.
      $('#pReveal').hidden = !(poll.shown && poll.correct >= 0);
      $('#pReveal').textContent = poll.correctShown ? 'Hide the correct answer' : 'Show the correct answer';
      $('#pReveal').classList.toggle('on', !!poll.correctShown);
      $('#pShow').classList.toggle('on', !!poll.shown);
      // Who chose what: the teacher's own (on the whiteboard, folded away until opened, since the class can see it).
      $('#pWhoBox').hidden = !poll.who;
      if (poll.who) {
        $('#pWhoSum').textContent = opts.self === 'board' ? 'Who chose what (the class can see this screen)' : 'Who chose what';
        const who = $('#pWho');
        who.textContent = '';
        const groups = [...shownIds.map((i) => [folded ? `Answer ${shownIds.indexOf(i) + 1}` : poll.choices[i], poll.who.filter((w) => picks(poll.kind, w.choice, i))]), ['No answer', poll.who.filter((w) => w.choice < 0)]];
        for (const [label, people] of groups) {
          if (!people.length) continue;
          const g = root.createElement('div');
          g.className = 'p-group';
          g.innerHTML = '<b></b><span></span>';
          g.querySelector('b').textContent = `${label} (${people.length})`;
          g.querySelector('span').textContent = people.map((w) => w.name + (w.choice >= 0 && !w.locked ? ' (not locked in)' : '')).join(', ');
          who.appendChild(g);
        }
      }
      tickPoll();
      if (poll.open && poll.leftMs != null) pollTick = setInterval(tickPoll, 250);
    }
    for (const b of $$('#pKind button')) b.addEventListener('click', () => { if (b.dataset.pkind === 'mc') prefs.pollCount = pollCount(); if (b.dataset.pkind !== pollKind()) { setupRight = -1; $('#pRightText').value = ''; } prefs.pollKind = b.dataset.pkind; savePrefs(); kindOpen = false; renderPollSetup(); });
    $('#pKindChange').addEventListener('click', () => { kindOpen = !kindOpen; renderPollSetup(); });
    $('#pRightText').addEventListener('input', () => renderPollSetup());
    $('#pEditCancel').addEventListener('click', () => { const back = editorFrom; closePollEdit(); showTab(back === 'prep' ? 'prep' : back === 'home' ? 'home' : 'poll'); });
    $('#pSaveTo').addEventListener('click', () => {
      if (!connected()) { notice('Not connected to the PC.'); return; }
      const spec = setupSpec();
      send({ t: 'boardPollSave', page: pEdit ? pEdit.page : -1, pageQ: pEdit ? pEdit.pageQ : -1, poll: spec });
      notice(pEdit ? `Saved to ${pEdit.where}.` : 'Saved on the page the whiteboard is on.', 3000);
      const back = editorFrom;
      closePollEdit();
      showTab(back === 'prep' ? 'prep' : back === 'home' ? 'home' : 'poll');
    });
    for (const id of ['#pQuestion', '#pRightText']) $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
    // The question box grows with what's typed, so a long question can be read back whole
    const fitQuestion = () => { const q = $('#pQuestion'); q.style.height = 'auto'; if (q.scrollHeight) q.style.height = `${q.scrollHeight + 2}px`; };
    $('#pQuestion').addEventListener('input', fitQuestion);
    $('#pFewer').addEventListener('click', () => { prefs.pollCount = Math.max(2, pollCount() - 1); savePrefs(); renderPollSetup(); });
    $('#pMoreChoices').addEventListener('click', () => { prefs.pollCount = Math.min(MC_MAX, pollCount() + 1); savePrefs(); renderPollSetup(); });
    for (const b of $$('#pTime button')) b.addEventListener('click', () => { if (pEdit) setupSecs = Number(b.dataset.psecs); else { prefs.pollSecs = Number(b.dataset.psecs); savePrefs(); } renderPollSetup(); }); // (a prepared poll's own time; else remembered)
    const pollTyped = () => {
      const secs = Math.min(3600, (Math.max(0, Math.floor(Number($('#pMin').value) || 0)) * 60) + Math.max(0, Math.min(59, Math.floor(Number($('#pSec').value) || 0))));
      if ($('#pMin').value === '' && $('#pSec').value === '') return;
      if (pEdit) setupSecs = secs; else { prefs.pollSecs = secs; savePrefs(); }
      renderPollSetup();
    };
    for (const id of ['#pMin', '#pSec']) {
      $(id).addEventListener('input', pollTyped);
      $(id).addEventListener('blur', () => setTimeout(renderPollSetup, 0));
      $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
    }
    $('#pToStudents').addEventListener('click', () => showTab('students'));
    $('#pStart').addEventListener('click', () => {
      if (!connected()) { notice('Not connected to the PC.'); return; }
      if (pollOnNow() && editorOpen) { notice('A poll is on now: finish it first, or Save this one for later.', 5000); return; }
      unlockAudio();
      const s = setupSpec();
      // A prepared poll started from the editor: from its page, so what the class answers is kept for it
      if (pEdit) send({ t: 'boardPollGo', page: pEdit.page });
      send({ t: 'pollStart', pcSound: prefs.pcSound, kind: s.kind, count: s.count, seconds: s.seconds, question: s.question, answers: s.answers,
        correct: s.correct, answer: s.answer, shuffle: s.shuffle, board: prefs.pollOnBoard !== false, background: s.kind === 'draw' && s.bg !== false,
        ...(pEdit ? { page: pEdit.page, pageQ: pEdit.pageQ, ...(pEdit.qid ? { qid: pEdit.qid } : {}) } : {}) });
      // ready for the next one
      closePollEdit();
    });
    $('#pBg').addEventListener('change', (e) => { if (pEdit) setupBg = e.target.checked; else { prefs.pollBg = e.target.checked; savePrefs(); } });

    // ---------- a draw poll: everyone's drawing, as a gallery (each on the poll's page, or white) ----------
    // Tap 2 to 4 to show them side by side on the whiteboard, or Show all. On the whiteboard (the class can see it) the
    // drawings appear only once the poll is closed; names only on the teacher's own iPad or iPhone.
    const drawBg = new Map(); // poll id -> { page, images: Map(id -> Image) } (asked of the PC once)
    let drawPick = [];
    function drawBgOf(id) {
      if (!drawBg.has(id)) { drawBg.set(id, null); send({ t: 'pollBg', id }); }
      return drawBg.get(id);
    }
    function onPollBg(m) {
      const images = new Map();
      for (const [id, url] of Object.entries(m.images || {})) { const img = root.createElement('img'); img.onload = () => renderDrawings(); img.src = url; images.set(Number(id), img); }
      drawBg.set(m.id, { page: m.page, images });
      renderDrawings();
    }
    function renderDrawings() {
      const p = poll;
      const box = $('#pDrawBox');
      const on = !!p && p.kind === 'draw';
      box.hidden = !on;
      if (!on) { drawPick = []; return; }
      const list = p.drawings || [];
      const keys = new Set(list.map((d) => d.key));
      drawPick = drawPick.filter((k) => keys.has(k));
      $('#pDrawNote').textContent = !p.drawings
        ? 'The drawings show here once you close the poll (the class can see this screen). Your iPad or iPhone shows them as they come in.'
        : !list.length ? 'No drawings locked in yet.'
        : p.answersShown ? `${p.answersShown === 1 ? 'A drawing is' : `${p.answersShown} drawings are`} on the whiteboard (no names unless ticked). Students see Look at the board.`
        : 'Tap 2 to 4 drawings to show side by side on the whiteboard, or Show all. No names unless you tick Show names.';
      const grid = $('#pDrawGrid');
      grid.textContent = '';
      const bg = p.bgId ? drawBgOf(p.bgId) : null;
      const E = window.PadEngine;
      list.forEach((d, i) => {
        const tile = root.createElement('button');
        tile.className = 'p-draw' + (drawPick.includes(d.key) ? ' on' : '');
        const at = drawPick.indexOf(d.key);
        tile.dataset.letter = at >= 0 ? 'ABCD'[at] : '';
        const c = root.createElement('canvas');
        c.width = 320; c.height = 180;
        tile.appendChild(c);
        const cap = root.createElement('span');
        cap.textContent = d.name || `#${i + 1}`;
        tile.appendChild(cap);
        if (E) {
          const g = c.getContext('2d');
          g.fillStyle = '#fff'; g.fillRect(0, 0, 320, 180);
          g.setTransform(320 / 1920, 0, 0, 320 / 1920, 0, 0);
          const own = E.configure({}).image;
          E.configure({ image: (id) => (bg && bg.images.get(id)) || null });
          try {
            if (bg) E.renderPage(g, { bg: bg.page.bg || 'white', h: bg.page.h || 1080, doc: bg.page.doc, items: bg.page.items || [] });
            for (const s of d.drawing || []) E.drawItem(g, s, false);
          } catch { /* a drawing that can't be drawn */ } finally { E.configure({ image: own }); }
        }
        tile.addEventListener('click', () => {
          const k = drawPick.indexOf(d.key);
          if (k >= 0) drawPick.splice(k, 1); else if (drawPick.length < 4) drawPick.push(d.key);
          renderDrawings();
        });
        grid.appendChild(tile);
      });
      $('#pDrawSide').disabled = drawPick.length < 2;
      $('#pDrawSide').textContent = drawPick.length >= 2 ? `Show these ${drawPick.length} side by side` : 'Show side by side';
      $('#pDrawAll').hidden = !list.length;
      $('#pDrawStop').hidden = !p.answersShown;
      $('#pDrawNameRow').hidden = !list.length;
    }
    $('#pDrawSide').addEventListener('click', () => { if (poll && drawPick.length >= 2) send({ t: 'pollShowAnswers', id: poll.id, keys: drawPick, named: $('#pDrawNames').checked }); });
    $('#pDrawAll').addEventListener('click', () => { if (poll) send({ t: 'pollShowAnswers', id: poll.id, all: true, named: $('#pDrawNames').checked }); });
    $('#pDrawStop').addEventListener('click', () => { if (poll) send({ t: 'pollShowAnswers', id: poll.id, keys: [] }); });
    $('#pSpotShow').addEventListener('click', () => { if (poll && spotPick.length) send({ t: 'pollSpot', choices: spotPick, named: $('#pSpotNames').checked }); });
    $('#pSpotStop').addEventListener('click', () => { send({ t: 'pollSpot', choices: [] }); });
    $('#pSpotNames').addEventListener('change', () => { if (poll && poll.spot && spotPick.length) send({ t: 'pollSpot', choices: spotPick, named: $('#pSpotNames').checked }); else renderSpotBox(true); });
    $('#pShuffle').addEventListener('change', (e) => { setupShuffle = e.target.checked; }); // (this poll only)
    $('#pShuffleDef').addEventListener('change', (e) => { setupShuffle = null; send({ t: 'pcSet', key: 'pollShuffle', value: e.target.checked }); });
    $('#pPageStart').addEventListener('click', () => {
      if (!connected()) { notice('Not connected to the PC.'); return; }
      if (!pagePoll) return;
      const q = pagePoll;
      send(pollStartMsg(q, { page: q.page ?? -1, pageQ: q.pageQ || 0 }));
    });
    $('#pOnBoard').addEventListener('change', (e) => { prefs.pollOnBoard = e.target.checked; savePrefs(); });
    $('#pOnBoardLive').addEventListener('click', () => send({ t: 'pollOnBoard', on: !!(poll && poll.onBoard === false) }));
    // Preparing polls (where there's a whiteboard to put them on: the PC's, and PadLink Go's).
    $('#pPrep').hidden = false; // (Add a poll works on the iPad too: it's saved on the page the whiteboard is on)
    $('#pPrepPaste').hidden = !opts.openPasteQuestions;
    $('#pPrepNote').hidden = true;
    $('#pPrepPage').addEventListener('click', () => openPollEdit({ from: 'prep' })); // (saved as a new question on the page the whiteboard is on)
    $('#pPrepPaste').addEventListener('click', () => opts.openPasteQuestions && opts.openPasteQuestions());
    $('#pMore').addEventListener('click', () => { unlockAudio(); send({ t: 'pollTime', seconds: 30, pcSound: prefs.pcSound }); });
    $('#pReopen').addEventListener('click', () => { unlockAudio(); send({ t: 'pollTime', seconds: 30, pcSound: prefs.pcSound }); }); // closed (time ran out): open again for 30 s (tap again for more)
    $('#pClose').addEventListener('click', () => send({ t: 'pollClose' }));
    $('#pShow').addEventListener('click', () => send({ t: 'pollShow', on: !(poll && poll.shown) }));
    $('#pReveal').addEventListener('click', () => send({ t: 'pollReveal', on: !(poll && poll.correctShown) }));
    $('#pNew').addEventListener('click', () => send({ t: 'pollEnd' }));
    $('#pExport').addEventListener('click', () => {
      if (!connected()) { notice('Not connected to the PC.'); return; }
      send({ t: 'pollExport', names: $('#pNames').checked });
    });
    $('#pReport').addEventListener('click', () => {
      if (!connected()) { notice('Not connected to the PC.'); return; }
      send({ t: 'pollReport', names: $('#pNames').checked });
    });
    $('#pResume').addEventListener('click', () => { const p = Number($('#pResume').dataset.page); if (Number.isInteger(p)) send({ t: 'boardPollGo', page: p }); });
    $('#pKeptReport').addEventListener('click', () => {
      if (!connected()) { notice('Not connected to the PC.'); return; }
      send({ t: 'pollReport', names: $('#pNames').checked, allDays: true });
    });
    // Clear: a second tap to be sure (it can't be undone)
    let keptSure = 0;
    $('#pKeptClear').addEventListener('click', () => {
      const b = $('#pKeptClear');
      if (!keptSure) {
        b.textContent = 'Tap again to clear them for good';
        b.classList.add('sure');
        keptSure = setTimeout(() => { keptSure = 0; b.textContent = 'Clear…'; b.classList.remove('sure'); }, 5000);
        return;
      }
      clearTimeout(keptSure); keptSure = 0;
      b.textContent = 'Clear…'; b.classList.remove('sure');
      send({ t: 'pollHistoryClear' });
    });

    /** The class lists to open the class with (the name picker's lists). */
    function renderStudentLists() {
      const lists = (rosters.rosters || []).filter((r) => kindOf(r) === 'class'); // (lists and numbers are the picker's only)
      $('#sNoLists').hidden = lists.length > 0;
      $('#sPick').hidden = !lists.length;
      const sel = $('#sRoster');
      const keep = sel.value || rosters.active;
      sel.textContent = '';
      for (const r of lists) {
        const o = root.createElement('option');
        o.value = r.id;
        o.textContent = `${r.name} (${r.students.length} names)`;
        sel.appendChild(o);
      }
      if (lists.some((r) => r.id === keep)) sel.value = keep;
    }
    $('#sOpenBtn').addEventListener('click', () => {
      if (!connected()) { notice('Not connected to the PC.'); return; }
      send({ t: 'studentsOpen', id: $('#sRoster').value, blank: !!students.startBlankPref });
    });
    $('#sCloseBtn').addEventListener('click', () => {
      const polls = (students.polls || []).length;
      const also = polls ? ` The results of ${polls === 1 ? 'this lesson’s poll' : `this lesson’s ${polls} polls`} are deleted too (Poll → Export as CSV keeps them).` : '';
      if (confirm('Close the class? Every student is disconnected and their boards are deleted.' + also)) send({ t: 'studentsClose' });
    });
    $('#sJoinBtn').addEventListener('click', () => send({ t: 'studentsJoin', on: !students.joinShown }));
    $('#sCorner').addEventListener('change', (e) => send({ t: 'pcSet', key: 'joinCorner', value: e.target.checked }));
    // Copy student link: navigator.clipboard where the page is secure (the PC), a hidden text box elsewhere (the iPad over the
    // school network)
    $('#sCopyLink').addEventListener('click', async () => {
      const link = students && students.joinAddress;
      if (!link) return;
      let ok = false;
      try { await navigator.clipboard.writeText(link); ok = true; } catch { /* not allowed here: the fallback below */ }
      if (!ok) {
        const t = root.createElement('textarea');
        t.value = link; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
        (root.body || document.body).appendChild(t); t.select();
        try { ok = document.execCommand('copy'); } catch { ok = false; }
        t.remove();
      }
      notice(ok ? `Copied ${link}. Paste it in Canvas, Clever or Hapara: students type the class's code each lesson.` : `Couldn't copy here. The link is ${link}`, 6000);
    });
    for (const b of $$('#sStart button')) b.addEventListener('click', () => {
      students.startBlankPref = b.dataset.blank === '1';
      onStudents(students); // shown at once; saved when the class opens
    });
    for (const b of $$('#sPace button')) b.addEventListener('click', () => send({ t: 'studentsPace', own: b.dataset.own === '1' }));
    $('#sDraw').addEventListener('click', () => send({ t: 'studentsDraw', on: !students.drawing }));
    $('#sEyes').addEventListener('click', () => send({ t: 'studentsEyes', on: !students.eyesUp }));
    $('#sCompareStop').addEventListener('click', () => send({ t: 'studentsCompareStop' }));
    $('#sKeepDraw').addEventListener('change', () => send({ t: 'studentsKeepDraw', on: $('#sKeepDraw').checked }));
    $('#pSelfSum').addEventListener('click', () => { $('#pSelfWho').dataset.touched = '1'; }); // the teacher folded or opened it: leave it so
    $('#sSelfCheck').addEventListener('change', () => send({ t: 'studentsSelfCheck', on: $('#sSelfCheck').checked }));
    $('#sLessonAll').addEventListener('click', () => send({ t: 'studentsLessonAll' }));
    $('#sSend').addEventListener('click', () => {
      send({ t: 'studentsSend' });
      notice('Sending the page you’re on to every student…', 3000);
    });
    $('#sLetIn').addEventListener('click', () => send({ t: 'studentsLetIn' }));
    for (const b of $$('#sVia button')) b.addEventListener('click', () => send({ t: 'studentsVia', network: b.dataset.net === '1' }));
    $('#sBoards').addEventListener('click', () => { if (gridUrl && opts.openGrid) opts.openGrid(gridUrl); });
    for (const box of $$('[data-stool]')) box.addEventListener('change', () => send({ t: 'studentsAllow', key: box.dataset.stool, on: box.checked }));

    // ---------- Home: big cards to start something; the Right now bar (above every tab) ----------
    for (const b of $$('#tabHome [data-hkind]')) b.addEventListener('click', () => {
      // This kind, in the editor: Start now asks it (once the class is open and no poll is on), Save keeps it on the page
      if (b.dataset.hkind === 'mc') prefs.pollCount = pollCount();
      openPollEdit({ kind: b.dataset.hkind, from: 'home' });
    });
    // Each card opens its own screen: only that tool (a screen that needs the class says so, with Open the class there)
    for (const b of $$('#tabHome [data-htool]')) b.addEventListener('click', () => {
      const t = b.dataset.htool;
      if (t === 'eyes') {
        if (students.open) $('#sEyes').click();
        else { showTab('students'); notice('Open the class first: then Eyes up covers every student’s screen.', 5000); }
      } else if (t === 'boards') {
        if (students.open && gridUrl && opts.openGrid) opts.openGrid(gridUrl);
        else { showTab('students'); if (!students.open) notice('Open the class first: then you can see every student’s board.', 5000); }
      } else showTab(t);
    });
    /** Home's Students card says what it does now: open the class, or who's here. */
    function renderHomeCards() {
      const s = students || {};
      $('#hStudentsTitle').textContent = s.open ? (s.name || 'Students') : 'Open the class';
      $('#hStudentsSub').textContent = s.open ? `${s.inClass || 0}${s.total ? ` of ${s.total}` : ''} here · join code, let them in` : 'Join code, who’s here, let them in';
      $('#hEyesTitle').textContent = s.open && s.eyesUp ? 'End Eyes up' : 'Eyes up';
      $('#hEyesSub').textContent = s.open && s.eyesUp ? 'Give students their screens back' : 'Cover every screen';
    }

    /** The Right now bar: the class, who's waiting, hands, the poll, the timer and Eyes up, each a tap from its tab. */
    let nowKey = '';
    renderNow = function renderNowBar() {
      renderHead();
      renderHomeCards();
      const s = students || {}, chips = [];
      const onBoard = opts.self === 'board'; // (the class can see the whiteboard: counts, no names)
      if (studentsOff) { /* PadLink in a browser: no students yet, only the timer below */ }
      else if (!s.open) chips.push(['off', 'No class open · Open one', 'students']);
      else {
        chips.push(['', `${s.inClass || 0}${s.total ? ` of ${s.total}` : ''} here`, 'people']); // (the head names the class)
        if (s.waiting) chips.push(['wait', `${s.waiting} waiting to come in`, 'people']);
        const hands = s.hands || [];
        if (hands.length) chips.push(['hand', `${hands.length} hand${hands.length === 1 ? '' : 's'} up` + (!onBoard && hands[0] && hands[0].name ? ` · ${hands[0].name}${hands.length > 1 ? ' …' : ''}` : ''), 'students']);
        if (poll) chips.push(['poll', poll.open ? `Poll open · ${poll.answered} of ${poll.total} answered` : 'Poll closed · results ready', 'poll']);
        if (s.eyesUp) chips.push(['eyes', 'Eyes up is on · End', 'eyes']);
      }
      if (timer.state !== 'idle') chips.push(['time' + (timer.state === 'done' ? ' done' : ''), timer.state === 'done' ? 'Time’s up' : `Timer ${fmtTime(timerLeft())}${timer.state === 'paused' ? ' · paused' : ''}`, 'timer']);
      const key = JSON.stringify(chips);
      if (key === nowKey) return;
      nowKey = key;
      const bar = $('#cNow');
      bar.replaceChildren();
      for (const [cls, text, go] of chips) {
        const b = root.createElement('button');
        b.type = 'button';
        b.className = cls;
        b.textContent = text;
        b.addEventListener('click', () => {
          if (go === 'eyes') { $('#sEyes').click(); return; }
          if (go !== 'people') { showTab(go); return; }
          // Who's here and who isn't: the Students tab, at who's waiting and who's not here yet (opened)
          showTab('students');
          const away = $('#sAwayBox');
          if (!away.hidden) away.open = true;
          const at = [$('#sWaitBox'), away].find((el) => !el.hidden);
          if (at) setTimeout(() => at.scrollIntoView({ block: 'start', behavior: 'smooth' }), 30);
        });
        bar.appendChild(b);
      }
    };

    $('#sAwayBox').open = opts.self !== 'board'; // (on the whiteboard the class can see it: a tap opens it)
    // ---------- Setup ----------
    // The set-once settings move in from the screens they lived on (the same controls: they work as before)
    const moveIn = (slot, els) => { for (const el of els) if (el) $(slot).appendChild(el); };
    const runFrom = (first, last) => { const out = []; for (let el = first; el; el = el.nextElementSibling) { out.push(el); if (el === last) break; } return out; };
    moveIn('#suJoining', [$('#sViaBox')]);
    moveIn('#suTools', [$('#sTools')]);
    moveIn('#suSounds', runFrom($('#sHandPc').closest('.card').previousElementSibling, $('#sHandRules')));
    moveIn('#suTimer', [...$('#tMore').children].filter((el) => el.tagName !== 'SUMMARY'));
    moveIn('#suPolls', [$('#pShuffleDefRow'), $('#pOnBoard').closest('label'), $('#sCheckRow')]);
    moveIn('#suPicker', [...$('#nMore').children].filter((el) => el.tagName !== 'SUMMARY'));
    for (const id of ['#tMore', '#nMore']) $(id).hidden = true;
    { const sm = $('#sMore'); const left = [...sm.children].filter((el) => el.tagName !== 'SUMMARY' && !(el.classList.contains('n-label') && /Students can use/.test(el.textContent))); for (const el of [...sm.children]) if (el.classList.contains('n-label') && /Students can use/.test(el.textContent)) el.remove(); sm.hidden = !left.length; }
    $('#suJoiningNone').hidden = false;
    function suShow(sec) {
      for (const b of $$('#suNav button')) b.classList.toggle('on', b.dataset.su === sec);
      for (const el of $$('#tabSetup .su-sec')) el.hidden = el.dataset.sec !== sec;
      $('#suPc').hidden = !opts.openPcSettings;
      $('#suJoiningNone').hidden = !$('#sViaBox').hidden; // (the choice is there when Remote mode is on)
    }
    for (const b of $$('#suNav button')) b.addEventListener('click', () => suShow(b.dataset.su));
    $('#cSetup').addEventListener('click', () => { if (prefs.tab === 'poll' && editorOpen) closePollEdit(); suShow('lists'); showTab('setup'); });
    $('#suPcBtn').addEventListener('click', () => opts.openPcSettings && opts.openPcSettings());
    // Class lists: each class, Edit (the same editor as before), and back to Setup when it's saved or put away
    let setupListEdit = false;
    function renderSetupLists() {
      for (const [boxId, kind] of [['#suLists', 'class'], ['#suOther', 'list']]) {
        const box = $(boxId);
        box.textContent = '';
        for (const r of (rosters.rosters || []).filter((x) => kindOf(x) === kind)) {
          const row = root.createElement('div');
          row.className = 'su-list';
          row.innerHTML = '<span><b></b><small></small></span><button type="button" class="su-move"></button><button type="button">Edit</button>';
          row.querySelector('b').textContent = r.name;
          const seats = r.seats ? Object.keys(r.seats).length : 0;
          row.querySelector('small').textContent = kind === 'list' ? `${r.students.length} item${r.students.length === 1 ? '' : 's'}`
            : `${r.students.length} student${r.students.length === 1 ? '' : 's'}` + (seats ? ' · home teams and seats' : '');
          // A class that's really group topics: to the other lists (and back)
          const move = row.querySelector('.su-move');
          move.textContent = kind === 'list' ? 'Make it a class' : 'Not students? Make it a list';
          move.addEventListener('click', () => send({ t: 'rosterKind', id: r.id, kind: kind === 'list' ? 'class' : 'list' }));
          row.querySelector('button:last-child').addEventListener('click', () => {
            prefs.pickSource = kind; savePrefs();
            $('#nRoster').value = r.id;
            rosters.active = r.id;
            setupListEdit = true;
            showTab('names');
            renderNames();
            $('#nEdit').click();
          });
          box.appendChild(row);
        }
        if (!box.children.length) { const p = root.createElement('p'); p.className = 'note'; p.textContent = kind === 'list' ? 'No other lists yet.' : 'No classes yet.'; box.appendChild(p); }
      }
    }
    const addIn = (kind) => { prefs.pickSource = kind; savePrefs(); setupListEdit = true; showTab('names'); $('#nNew').click(); };
    $('#suAddList').addEventListener('click', () => addIn('class')); // (a new class, or a list, in the same editor)
    $('#suAddOther').addEventListener('click', () => addIn('list'));
    const backToSetup = () => setTimeout(() => { if (!setupListEdit || !$('#nEditor').hidden) return; setupListEdit = false; showTab('setup'); }, 0);
    $('#nEditor').addEventListener('submit', backToSetup);
    $('#nCancel').addEventListener('click', backToSetup);
    $('#nDelete').addEventListener('click', backToSetup);

    renderTimer();
    renderNow();
    showTab(prefs.tab);

    return {
      /** PadLink in a browser on a computer: no students there yet. */
      noStudents,
      /** The panel was opened: switch the sound on (a tap opened it) and get the class lists. */
      opened() {
        unlockAudio();
        showTab(prefs.tab);
        send({ t: 'rosters' });
        if (onStudentsTab() || prefs.tab === 'poll' || prefs.tab === 'home') send({ t: 'students' });
      },
      /** Start the whiteboard page's poll (the control screen's Start tag): as Class tools → Poll does. */
      startPagePoll() { $('#pPageStart').click(); },
      /** A message from the PC; true if it was for the class tools. */
      onMessage(msg) {
        if (msg.t === 'timer') onTimer(msg);
        else if (msg.t === 'rosters') onRosters(msg);
        else if (msg.t === 'picked') onPicked(msg);
        else if (msg.t === 'students') onStudents(msg);
        else if (msg.t === 'pollBg') onPollBg(msg); // a draw poll's page, for the gallery
        else if (msg.t === 'pollChime') { if (opts.deviceSound && prefs.padSound) chime(true); }
        else if (msg.t === 'handChime') { if (opts.deviceSound && prefs.handSound) handChime(); if (opts.onHandChime) opts.onHandChime(msg); }
        else if (msg.t === 'lobbyChime') { if (opts.deviceSound && prefs.lobbySound !== false) lobbyChime(); }
        else return false;
        return true;
      },
      get prefs() { return prefs; },
      /** Show one of the screens ('timer', 'names', 'students', 'pages', 'teams', 'wall', 'poll'). */
      showTab(tab) { showTab(tab); send({ t: 'rosters' }); },
    };
  }

  /** Fill a big-answers card: the eyebrow, the question, and each picked answer (A, B…) with who wrote it if named. */
  function fillSpot(card, spot, question, no) {
    const n = spot.items.length;
    card.querySelector('.poll-eyebrow').textContent = n === 1 ? 'An answer from the class' : `${n} answers from the class`;
    card.querySelector('h2').textContent = question || `Poll ${no || ''}`.trim();
    const grid = card.querySelector('.spot-grid');
    grid.className = `spot-grid n${n}`;
    grid.textContent = '';
    spot.items.forEach((it, i) => {
      const el = document.createElement('div');
      el.className = 'spot-item';
      el.innerHTML = '<b></b><p></p><small></small>';
      el.querySelector('b').textContent = String(i + 1);
      el.querySelector('p').textContent = it.text;
      el.querySelector('small').textContent = spot.named && it.names && it.names.length ? it.names.join(', ') : '';
      grid.appendChild(el);
    });
  }

  // ---------- Word cloud: the class's words, the most given biggest, the biggest in the middle ----------
  const CLOUD_COLORS = ['#2f6bff', '#7048e8', '#0b8a5f', '#d9480f', '#c2255c', '#0c8599', '#5c940d', '#9c36b5'];
  /**
   * Fill a results chart with a word cloud: labels are the answers (as shown), counts how many gave each. how.mine:
   * the index of this student's own answer (underlined); how.grow: the words pop in one after another.
   */
  function fillCloud(el, labels, counts, how = {}) {
    el.textContent = '';
    const items = labels.map((t, i) => ({ t, n: counts[i] || 0, i })).filter((x) => x.n > 0);
    if (!items.length) { const p = document.createElement('p'); p.className = 'cloud-empty'; p.textContent = 'No words yet.'; el.appendChild(p); return; }
    const most = Math.max(...items.map((x) => x.n)), least = Math.min(...items.map((x) => x.n));
    items.sort((a, b) => b.n - a.n || String(a.t).localeCompare(String(b.t)));
    const placed = [];
    items.forEach((x, k) => (k % 2 ? placed.unshift(x) : placed.push(x))); // most given in the middle, fewer out to the sides
    placed.forEach((x, k) => {
      const w = document.createElement('span');
      const r = most === least ? 0.55 : (x.n - least) / (most - least);
      w.className = 'cloud-word' + (x.i === how.mine ? ' mine' : '');
      w.style.fontSize = `${(1 + r * 2.4).toFixed(2)}em`;
      w.style.fontWeight = r > 0.6 ? '800' : r > 0.25 ? '700' : '600';
      w.style.color = CLOUD_COLORS[x.i % CLOUD_COLORS.length];
      if (how.grow) w.style.animationDelay = `${(0.12 + k * 0.05).toFixed(2)}s`;
      w.textContent = x.t;
      w.title = `${x.t}: ${x.n}`;
      el.appendChild(w);
    });
    el.classList.toggle('grow', !!how.grow);
  }

  // ---------- Fist to Five: a hand for each choice (0 a fist … 5 all five fingers), and the class's average ----------
  const FIST_HANDS = ['✊', '☝️', '✌️', '🤟', '🖖', '🖐️'];
  /** The average of a Fist to Five poll (counts for 0–5), to one decimal; '' if nobody answered. */
  function fistAverage(counts) {
    const n = counts.reduce((a, b) => a + (b || 0), 0);
    return n ? (counts.reduce((a, c, i) => a + i * (c || 0), 0) / n).toFixed(1) : '';
  }

  window.PadClass = { Panel, fmtTime, fillSpot, fillCloud, FIST_HANDS, fistAverage };
})();

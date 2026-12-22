// The holiday party re-enactment. Scripted: nothing is sent anywhere.
{
  const $ = (id) => document.getElementById(id);
  const stage = $('stage'), chat = $('chat-log'), phone = $('phone-log'), replay = $('replay');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let run = 0; // goes up on every restart, so an old run stops itself

  const el = (tag, cls, ...kids) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    node.append(...kids);
    return node;
  };
  const p = (...kids) => el('p', '', ...kids);
  const add = (log, node) => {
    log.append(node);
    log.scrollTop = log.scrollHeight;
    return node;
  };
  const ai = (...kids) => add(chat, el('div', 'ai', el('p', 'from', 'AI'), ...kids));
  const me = (text) => add(chat, el('p', 'me', text));

  const show = (view) => {
    stage.dataset.view = view;
    for (const b of stage.querySelectorAll('[data-show]')) b.setAttribute('aria-pressed', b.dataset.show === view);
  };
  const choices = (...list) => {
    const row = el('div', 'actions');
    for (const [label, action, plain] of list) {
      const b = el('button', plain ? 'button small plain' : 'button small', label);
      b.type = 'button';
      b.addEventListener('click', () => { row.remove(); chat.focus({ preventScroll: true }); action(); });
      row.append(b);
    }
    return add(chat, row);
  };

  // Runs steps in order: [milliseconds to wait, what to do].
  const play = async (steps) => {
    const mine = run;
    for (const [wait, step] of steps) {
      await new Promise((r) => setTimeout(r, calm.matches ? Math.min(wait, 700) : wait));
      if (mine !== run) return;
      step();
    }
  };

  const start = () => {
    run++;
    chat.replaceChildren();
    phone.replaceChildren(el('p', 'quiet', 'Nothing waiting. Nobody needs you right now. Enjoy it.'));
    show('laptop');
    me('What’s our budget for the holiday party?');
    ai(p('I found two answers. The planning doc says $5,000 and a later Slack thread says $3,500, so I’m not sure which is right. Want me to ask Linda? She posted in that thread.'));
    choices(
      ['Yes, ask Linda', ask],
      ['No, leave it', () => { me('No, leave it'); ai(p('Okay. I haven’t contacted anyone.')); }, true],
    );
  };

  const ask = () => {
    let typing, reuse;
    me('Yes, ask Linda');
    play([
      [700, () => ai(p('Asked Linda. I’ll let you know.'))],
      [1300, () => {
        show('phone');
        phone.replaceChildren();
        stage.querySelector('.phone').classList.add('buzz');
        add(phone, el('div', 'slack',
          el('p', 'from', 'Ask Dave'),
          p('Kyle Legare is working on the holiday party and found two budgets.'),
          el('ul', '', el('li', '', 'Holiday party plan, 1 Dec: $5,000'), el('li', '', '#holiday-party thread, 9 Dec: $3,500')),
          p('Which budget is right for the holiday party?'),
          el('div', 'chips', el('span', '', 'Reply'), el('span', '', 'Not me'), el('span', '', 'Ask someone else')),
          el('small', '', 'Asking you because you posted in that thread. Sent by Kyle using Ask Dave.')));
      }],
      [3600, () => add(phone, el('p', 'later', '14 minutes later'))],
      [700, () => { typing = add(phone, el('p', 'slack', el('small', '', 'Linda is typing…'))); }],
      [1800, () => {
        typing.remove();
        add(phone, el('div', '', el('p', 'from', 'Linda'), p('$3,500. And no karaoke this year.')));
      }],
      [1300, () => {
        reuse = el('span', '', 'Yes, anyone here');
        add(phone, el('div', 'slack', el('p', 'from', 'Ask Dave'), p('Thanks. Can I reuse this if someone else asks? This is all they’d see, with your name on it:'), el('p', 'seen', 'Linda was asked: Which budget is right for the holiday party?', document.createElement('br'), '$3,500. And no karaoke this year.'),
          el('div', 'chips', reuse, el('span', '', 'No, just Kyle'))));
      }],
      [1600, () => reuse.classList.add('picked')],
      [1300, () => {
        show('laptop');
        add(chat, el('div', 'dm', el('p', 'from', 'Slack message from Ask Dave'),
          p('Linda answered your question about the holiday party budget:'), p('“$3,500. And no karaoke this year.”')));
        choices(['What did Linda say?', answer]);
      }],
    ]);
  };

  const answer = () => {
    me('What did Linda say?');
    play([[900, () => {
      ai(p('It’s $3,500, and no karaoke this year. That’s what Linda said just now.'));
      choices(['Skip to Thursday', later]);
    }]]);
  };

  const later = () => {
    add(chat, el('p', 'later', 'Thursday. Sam’s AI chat.'));
    play([
      [600, () => me('How much can we spend on the party?')],
      [1300, () => ai(p('$3,500, and no karaoke. That’s what Linda said on Monday.'))],
    ]);
  };

  stage.querySelector('.phone').addEventListener('animationend', (e) => e.currentTarget.classList.remove('buzz'));
  for (const b of stage.querySelectorAll('[data-show]')) b.addEventListener('click', () => show(b.dataset.show));
  replay.addEventListener('click', start);
  $('transcript').open = false;
  stage.hidden = replay.hidden = false;
  start();
}

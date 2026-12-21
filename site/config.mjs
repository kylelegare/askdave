// Everything that might change before launch lives here.
export default {
  name: 'Ask Dave',

  // Placeholder. Kyle hasn't picked a domain, and .example can never resolve.
  domain: 'askdave.example',

  github: 'https://github.com/kylelegare/askdave',

  // Where support and security mail goes. While null, the pages say there isn't an address yet.
  // Slack wants a real one before the app can be listed.
  contactEmail: null,

  // False shows "not open yet" on /add. True shows the invite code form, which sends to /install.
  installOpen: false,
};

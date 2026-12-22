// Prints the Slack app manifest for one address: npm run manifest -- https://askdave.example.workers.dev
const base = process.argv[2]?.replace(/\/+$/, "");
if (!base || !/^https:\/\/[^/]+$/.test(base)) {
  console.error("Give the address Ask Dave runs at, such as https://askdave.yourname.workers.dev");
  process.exit(1);
}
console.log(JSON.stringify({
  _metadata: { major_version: 2, minor_version: 1 },
  display_information: {
    name: "Ask Dave",
    description: "When someone's AI isn't sure, I find the coworker who is and ask them.",
    background_color: "#1f2426",
  },
  features: {
    app_home: { home_tab_enabled: true, messages_tab_enabled: true, messages_tab_read_only_enabled: false },
    bot_user: { display_name: "Ask Dave", always_online: false },
  },
  oauth_config: {
    redirect_urls: [`${base}/oauth/slack/callback`],
    scopes: { bot: ["chat:write", "im:write", "im:history", "users:read", "dnd:read"] },
  },
  settings: {
    event_subscriptions: { request_url: `${base}/slack/events`, bot_events: ["app_home_opened", "app_uninstalled", "message.im", "team_join", "tokens_revoked", "user_change"] },
    interactivity: { is_enabled: true, request_url: `${base}/slack/actions` },
    org_deploy_enabled: false,
    socket_mode_enabled: false,
    token_rotation_enabled: false,
  },
}, null, 2));

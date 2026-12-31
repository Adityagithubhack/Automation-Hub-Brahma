import styles from "./HowToUse.module.css";

const sections: { id: string; title: string; body: string[]; points?: string[] }[] = [
  {
    id: "getting-started",
    title: "Getting started",
    body: [
      "Sign in with your email or Google account, then finish the short setup: choose a username and connect your YouTube channel. Your name and channel name appear at the top of the app, so you always know which account you are using.",
      "On a phone, Brahma works like an app: Home, Trends, Create, Explorer, and More are always at the bottom. Everything else lives inside More. On a computer, the same sections are in the side menu.",
      "You can also install Brahma on your home screen. On iPhone, tap Share in Safari and choose Add to Home Screen. On Android, use the Install option or the browser menu. The installed app opens full screen, without the browser bar.",
    ],
  },
  {
    id: "home",
    title: "Home",
    body: [
      "Home shows today's focus, your recent projects, and a short getting-started guide when your account is new. Use it to continue where you left off instead of starting from zero every time.",
    ],
  },
  {
    id: "trends",
    title: "Trends",
    body: [
      "Trends shows what is popular on YouTube right now, so you can pick a video idea with real demand behind it. The For you view uses your channel's country and topic. You can also switch to Global or your Region, and filter by category.",
      "Tap any trending video to open it in the Explorer, or use it as the starting point for your own video in AI Studio. Trends are a guide, not a promise: a trending topic still needs your own angle.",
    ],
  },
  {
    id: "create",
    title: "Create (AI Studio)",
    body: [
      "Create is where a video is made, step by step. Start from an idea or a trend, generate and edit the script, create the voiceover, choose visuals and footage, make a thumbnail, and render the final video. Nothing is published until you review it and choose to publish to your own channel.",
      "While a video is being made, Brahma shows the real stage and progress, such as waiting in line, making your video, or done. You can leave the page and come back; the work continues.",
      "Finished render files, including thumbnails, are kept for 48 hours and then deleted automatically. Publish or save anything you want to keep before that time ends. Your project records and scripts stay in your account.",
    ],
    points: [
      "Always read the script and check facts before publishing. AI can be wrong.",
      "Only use music, footage, and images you have the right to use.",
      "If a step fails, Brahma explains the problem in simple words and what to do next.",
    ],
  },
  {
    id: "explorer",
    title: "Video Explorer",
    body: [
      "The Explorer is a full YouTube watching space inside Brahma, with no ads interrupting you. Search videos, channels, and playlists, or paste a YouTube link. Recent searches are saved on your device and can be cleared at any time.",
      "In Videos mode you get an endless feed of normal videos. Scroll down for more, and tap Refresh for a fresh set. Videos you have already seen are not shown again and again; they only return when there is truly nothing new left, or when YouTube's daily search limit is reached and saved videos repeat quietly instead of showing an error.",
      "Use the category chips and filters to narrow results, and open any channel to see its videos and subscribe on YouTube.",
    ],
  },
  {
    id: "shorts",
    title: "Shorts and your custom feed",
    body: [
      "Switch to Shorts in the Explorer for a full-screen, swipe-up feed like YouTube Shorts and Instagram Reels. Shorts play automatically with sound, load ahead so swiping feels instant, and never run out: new Shorts keep loading as you scroll.",
      "Make the feed yours: tap Make your feed and write the type of Shorts you want, for example funny cricket moments. Your feed changes to that type and is saved for you, so next time it opens the same way. Clear it any time to return to trending Shorts immediately. You can also search inside Shorts directly.",
      "On a slow connection, a Short starts at lower quality so it plays right away, then improves by itself as your connection improves. The line at the very bottom shows how much of the Short is left.",
    ],
    points: [
      "Auto next: when on, the next Short starts by itself. When off, the same Short loops.",
      "Tap the video to pause or play. Use Mute, Save, Share, and the YouTube button on the side.",
      "The channel name, logo, and Subscribe button are shown at the bottom of every Short.",
      "Seen Shorts do not repeat. Every custom feed remembers its own seen Shorts separately.",
    ],
  },
  {
    id: "library",
    title: "Saved, History, Notes, and Channels",
    body: [
      "Saved holds videos and playlists you chose to keep. You can rename a saved video to your own title, reorder playlist videos by dragging or with the up and down buttons, and remove anything at any time.",
      "History shows what you watched recently, and half-watched videos resume from where you stopped. Notes lets you save a note at an exact moment in a video; tap the time to jump back to that second. All notes are collected in the Notes tab, grouped by video, with search.",
      "Channels holds your favourite channels. Star a channel and its latest videos appear at the top of the Explorer, so you never miss a new upload from creators you follow.",
    ],
  },
  {
    id: "player",
    title: "The video player",
    body: [
      "The player supports fullscreen, theater mode, playback speed, quality choices, captions through YouTube's own caption button, a sleep timer, and a lock that hides the controls until you tap again. Normal videos fill the screen in landscape; Shorts fill it in portrait.",
      "Share opens your phone's real share sheet, so you can send a video to WhatsApp or any other app. When you move to another part of Brahma, the video keeps playing in a small floating player that you can drag and resize; its buttons appear briefly when you touch it.",
      "Two honest limits: YouTube allows playback speed up to 2x in embedded players, so Brahma does not pretend to offer more. And on iPhone, a website cannot keep playing after you leave the app or lock the phone; inside Brahma, playback continues in the floating player.",
    ],
  },
  {
    id: "videos-growth-analytics",
    title: "Videos, Growth, and Analytics",
    body: [
      "Videos shows your own channel's uploads. Growth and Analytics show how your channel and videos are performing, with clear tabs for performance, growth signals, and what Brahma has learned from your results. Use them to decide what to make next, based on your own numbers.",
    ],
  },
  {
    id: "providers-controls",
    title: "AI Providers and AI Controls",
    body: [
      "AI Providers is where you connect the AI services Brahma uses for text, images, voice, and footage. Some services work right away; others need your own API key, which you paste once. Turn each provider on or off, and use AI Controls to choose which provider handles each task.",
      "Create and Trends unlock once the required providers are connected and turned on. If a provider runs out of quota or a key stops working, Brahma tells you plainly instead of failing silently.",
    ],
  },
  {
    id: "settings",
    title: "Settings and your account",
    body: [
      "Settings holds your profile (name, username, and profile picture), theme choice, workspace preferences, and storage information. Brahma opens in dark mode by default; switch to light mode any time with the sun and moon button or in Settings. Your choice is remembered.",
      "Changing your profile picture deletes the old one from Brahma storage. You can disconnect YouTube at any time, and log out from the More menu or the account menu.",
    ],
  },
  {
    id: "privacy-help",
    title: "Privacy, terms, and help",
    body: [
      "Brahma has no ads and does not sell your data. The full details are in the Privacy Policy and Terms of Service, linked from Help & Support and Settings. If something is broken or unclear, open Help & Support and send a message; never include passwords, API keys, or verification codes in it.",
    ],
  },
];

export default function HowToUse() {
  return (
    <main className={styles.page}>
      <span className={styles.eyebrow}>BRAHMA GUIDE</span>
      <h1>How to use Brahma</h1>
      <p>
        Everything in Brahma, explained from A to Z in simple English: what
        each part does, how to use it, and the few honest limits to know
        about.
      </p>
      <nav className={styles.contents} aria-label="Guide contents">
        <strong>Contents</strong>
        {sections.map((section) => (
          <a key={section.id} href={`#how-${section.id}`}>{section.title}</a>
        ))}
      </nav>
      {sections.map((section) => (
        <section key={section.id} id={`how-${section.id}`}>
          <h2>{section.title}</h2>
          {section.body.map((paragraph) => (
            <p key={paragraph.slice(0, 40)}>{paragraph}</p>
          ))}
          {section.points && (
            <ul>
              {section.points.map((point) => (
                <li key={point.slice(0, 40)}>{point}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <section>
        <h2>Still stuck?</h2>
        <p>
          Open <strong>Help &amp; Support</strong> in the More menu and tell us
          what happened. You can also read the{" "}
          <a href="/privacy">Privacy Policy</a> and{" "}
          <a href="/terms">Terms of Service</a> at any time.
        </p>
      </section>
    </main>
  );
}

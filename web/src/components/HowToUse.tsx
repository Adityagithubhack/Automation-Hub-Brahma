import type { CSSProperties } from "react";
import styles from "./HowToUse.module.css";

type Step = { title: string; text: string };
type Section = {
  id: string;
  icon: string;
  hue: number;
  title: string;
  intro: string;
  steps: Step[];
  note?: string;
};

const sections: Section[] = [
  {
    id: "getting-started",
    icon: "✦",
    hue: 258,
    title: "Getting started",
    intro: "Set up your account once, then Brahma remembers everything for you.",
    steps: [
      {
        title: "Sign in",
        text: "Sign in with your email or Google account, then finish the short setup: choose a username and connect your YouTube channel.",
      },
      {
        title: "Know your account",
        text: "Your name and channel name appear at the top of the app, so you always know which account you are using.",
      },
      {
        title: "Find your way around",
        text: "On a phone, Home, Trends, Create, Explorer, and More are always at the bottom, and everything else lives inside More. On a computer, the same sections are in the side menu.",
      },
      {
        title: "Install Brahma (optional)",
        text: "On iPhone, tap Share in Safari and choose Add to Home Screen. On Android, use the Install option or the browser menu. The installed app opens full screen, without the browser bar.",
      },
    ],
  },
  {
    id: "home",
    icon: "⌂",
    hue: 222,
    title: "Home",
    intro: "Your starting point every time you open Brahma.",
    steps: [
      {
        title: "See today's focus",
        text: "Home shows today's focus and your recent projects at a glance.",
      },
      {
        title: "Continue where you left off",
        text: "Jump straight back into your latest work instead of starting from zero every time.",
      },
      {
        title: "Follow the starter guide",
        text: "When your account is new, a short three-step guide shows you exactly what to do first. It disappears once you have projects of your own.",
      },
    ],
  },
  {
    id: "trends",
    icon: "↗",
    hue: 160,
    title: "Trends",
    intro: "See what is popular on YouTube right now, then pick an idea with real demand behind it.",
    steps: [
      {
        title: "Start with For you",
        text: "The For you view uses your channel's country and topic, so the trends match your audience. You can also switch to Global or your Region.",
      },
      {
        title: "Filter by category",
        text: "Narrow the list with the category filters to find ideas in your niche.",
      },
      {
        title: "Act on an idea",
        text: "Tap any trending video to open it in the Explorer, or use it as the starting point for your own video in AI Studio.",
      },
    ],
    note: "Trends are a guide, not a promise: a trending topic still needs your own angle.",
  },
  {
    id: "create",
    icon: "+",
    hue: 280,
    title: "Create (AI Studio)",
    intro: "Where a video is made, step by step, with you in control at every stage.",
    steps: [
      {
        title: "Start from an idea",
        text: "Begin with your own idea or pick one from Trends.",
      },
      {
        title: "Generate and edit the script",
        text: "Brahma writes a first draft; you read it, fix it, and make it yours. Always check the facts — AI can be wrong.",
      },
      {
        title: "Create the voiceover",
        text: "Turn the script into a spoken voiceover in one step.",
      },
      {
        title: "Choose visuals and footage",
        text: "Pick the footage and visuals that carry each part of the script. Only use music, footage, and images you have the right to use.",
      },
      {
        title: "Make the thumbnail",
        text: "Generate a thumbnail that matches the video's promise.",
      },
      {
        title: "Render the final video",
        text: "Brahma shows the real stage and progress — waiting in line, making your video, or done. You can leave the page and come back; the work continues.",
      },
      {
        title: "Review, then publish",
        text: "Nothing is published until you review it and choose to publish to your own channel.",
      },
    ],
    note: "Finished render files, including thumbnails, are kept for 48 hours and then deleted automatically. Publish or save anything you want to keep before that time ends. Your project records and scripts stay in your account. If a step fails, Brahma explains the problem in simple words and what to do next.",
  },
  {
    id: "explorer",
    icon: "◎",
    hue: 205,
    title: "Video Explorer",
    intro: "A full YouTube watching space inside Brahma — with no ads interrupting you.",
    steps: [
      {
        title: "Search anything",
        text: "Type what you want, tap the mic and speak, or paste a YouTube link. Recent searches are saved on your device and can be cleared at any time.",
      },
      {
        title: "Scroll the Videos feed",
        text: "In Videos mode you get an endless feed of normal videos. Scroll down for more, and tap Refresh for a fresh set.",
      },
      {
        title: "No repeats, no errors",
        text: "Videos you have already seen are not shown again and again. They only return when there is truly nothing new left, or when YouTube's daily search limit is reached — then saved videos repeat quietly instead of showing you an error.",
      },
      {
        title: "Narrow it down",
        text: "Use the category chips and filters to focus results, and open any channel to see its videos and subscribe on YouTube.",
      },
    ],
  },
  {
    id: "shorts",
    icon: "▶",
    hue: 348,
    title: "Shorts and your custom feed",
    intro: "A full-screen, swipe-up feed like YouTube Shorts and Instagram Reels — but the feed is yours to command.",
    steps: [
      {
        title: "Switch to Shorts",
        text: "In the Explorer, tap Shorts. Shorts play automatically with sound, load ahead so swiping feels instant, and never run out: new Shorts keep loading as you scroll.",
      },
      {
        title: "Make your feed",
        text: "Tap Make your feed and write the type of Shorts you want, for example funny cricket moments. Your feed changes to that type and is saved for you, so next time it opens the same way.",
      },
      {
        title: "Clear it any time",
        text: "Clear your custom feed and trending Shorts start immediately. You can also search inside Shorts directly.",
      },
      {
        title: "Control playback",
        text: "Tap the video to pause or play. Auto next on means the next Short starts by itself; off means the same Short loops. Mute, Save, Share, and the YouTube button sit on the side, and the channel name, logo, and Subscribe button are at the bottom of every Short.",
      },
    ],
    note: "On a slow connection, a Short starts at lower quality so it plays right away, then improves by itself as your connection improves. The line at the very bottom shows how much of the Short is left. Seen Shorts do not repeat, and every custom feed remembers its own seen Shorts separately.",
  },
  {
    id: "library",
    icon: "★",
    hue: 38,
    title: "Saved, History, Notes, and Channels",
    intro: "Your personal library inside the Explorer, in one swipeable strip.",
    steps: [
      {
        title: "Saved",
        text: "Videos and playlists you chose to keep. Rename a saved video to your own title, reorder playlist videos by dragging or with the up and down buttons, and remove anything at any time.",
      },
      {
        title: "History",
        text: "What you watched recently. Half-watched videos resume from exactly where you stopped.",
      },
      {
        title: "Notes",
        text: "Save a note at an exact moment in a video, then tap the time to jump back to that second. All notes are collected in the Notes tab, grouped by video, with search.",
      },
      {
        title: "Channels",
        text: "Star a favourite channel and its latest videos appear at the top of the Explorer, so you never miss a new upload from creators you follow.",
      },
    ],
  },
  {
    id: "player",
    icon: "▣",
    hue: 190,
    title: "The video player",
    intro: "A proper player, built for watching without fighting the controls.",
    steps: [
      {
        title: "Go fullscreen or theater",
        text: "Normal videos fill the screen in landscape; Shorts fill it in portrait. Theater mode gives you a bigger stage without leaving the page.",
      },
      {
        title: "Tune playback",
        text: "Change speed and quality, use captions through YouTube's own caption button, set a sleep timer, or lock the controls so nothing is tapped by mistake — tap again to unlock.",
      },
      {
        title: "Share for real",
        text: "Share opens your phone's real share sheet, so you can send a video to WhatsApp or any other app.",
      },
      {
        title: "Keep watching while you move",
        text: "Move to another part of Brahma and the video keeps playing in a small floating player. Drag it anywhere, resize it with a pinch, and tap it to bring its buttons back for a moment.",
      },
    ],
    note: "Two honest limits: YouTube allows playback speed up to 2x in embedded players, so Brahma does not pretend to offer more. And on iPhone, a website cannot keep playing after you leave the app or lock the phone; inside Brahma, playback continues in the floating player.",
  },
  {
    id: "videos-growth-analytics",
    icon: "▤",
    hue: 140,
    title: "Videos, Growth, and Analytics",
    intro: "Your own channel's numbers, turned into decisions.",
    steps: [
      {
        title: "Videos",
        text: "See your own channel's uploads in one place.",
      },
      {
        title: "Growth",
        text: "Follow growth signals and what Brahma has learned from your results.",
      },
      {
        title: "Analytics",
        text: "Check how your channel and videos are performing, then decide what to make next based on your own numbers.",
      },
    ],
  },
  {
    id: "providers-controls",
    icon: "⚙",
    hue: 265,
    title: "AI Providers and AI Controls",
    intro: "Connect the AI services once; Brahma routes every task to the right one.",
    steps: [
      {
        title: "Connect providers",
        text: "AI Providers is where you connect the services Brahma uses for text, images, voice, and footage. Some work right away; others need your own API key, which you paste once.",
      },
      {
        title: "Turn them on or off",
        text: "Each provider has its own switch, so you decide what Brahma may use.",
      },
      {
        title: "Route each task",
        text: "In AI Controls, choose which provider handles each task — one for scripts, another for images, and so on.",
      },
    ],
    note: "Create and Trends unlock once the required providers are connected and turned on. If a provider runs out of quota or a key stops working, Brahma tells you plainly instead of failing silently.",
  },
  {
    id: "settings",
    icon: "◐",
    hue: 230,
    title: "Settings and your account",
    intro: "Your profile, theme, and preferences — remembered across visits.",
    steps: [
      {
        title: "Edit your profile",
        text: "Change your name, username, and profile picture. Changing your picture deletes the old one from Brahma storage.",
      },
      {
        title: "Pick your theme",
        text: "Brahma opens in dark mode by default. Switch to light mode any time with the sun and moon button or in Settings; your choice is remembered.",
      },
      {
        title: "Manage your account",
        text: "Check workspace preferences and storage, disconnect YouTube at any time, and log out from the More menu or the account menu.",
      },
    ],
  },
  {
    id: "privacy-help",
    icon: "⛨",
    hue: 172,
    title: "Privacy, terms, and help",
    intro: "No ads, no data selling, and a human-readable policy.",
    steps: [
      {
        title: "Read the policies",
        text: "The full details are in the Privacy Policy and Terms of Service, linked from Help & Support and Settings.",
      },
      {
        title: "Ask for help",
        text: "If something is broken or unclear, open Help & Support and send a message describing what happened.",
      },
    ],
    note: "Never include passwords, API keys, or verification codes in a support message.",
  },
];

export default function HowToUse() {
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <span className={styles.orbA} aria-hidden="true" />
        <span className={styles.orbB} aria-hidden="true" />
        <span className={styles.eyebrow}>BRAHMA GUIDE</span>
        <h1>How to use Brahma</h1>
        <p>
          Everything in Brahma, explained from A to Z in simple English:
          what each part does, the exact steps to use it, and the few
          honest limits to know about.
        </p>
        <div className={styles.heroChips}>
          <span>No ads</span>
          <span>Custom Shorts feed</span>
          <span>Fresh feed, no repeats</span>
          <span>Installs on any phone</span>
        </div>
      </header>

      <nav className={styles.contents} aria-label="Guide contents">
        {sections.map((section) => (
          <a
            key={section.id}
            href={`#how-${section.id}`}
            style={{ "--hue": section.hue } as CSSProperties}
          >
            <span className={styles.contentsIcon} aria-hidden="true">
              {section.icon}
            </span>
            {section.title}
          </a>
        ))}
      </nav>

      {sections.map((section, index) => (
        <section
          key={section.id}
          id={`how-${section.id}`}
          className={styles.card}
          style={
            {
              "--hue": section.hue,
              animationDelay: `${Math.min(index, 6) * 70}ms`,
            } as CSSProperties
          }
        >
          <div className={styles.cardHead}>
            <span className={styles.iconChip} aria-hidden="true">
              {section.icon}
            </span>
            <div>
              <h2>{section.title}</h2>
              <p className={styles.intro}>{section.intro}</p>
            </div>
          </div>
          <ol className={styles.steps}>
            {section.steps.map((step, stepIndex) => (
              <li key={step.title} className={styles.step}>
                <span className={styles.stepNumber} aria-hidden="true">
                  {stepIndex + 1}
                </span>
                <div className={styles.stepBody}>
                  <strong>{step.title}</strong>
                  <p>{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
          {section.note && (
            <p className={styles.note}>
              <span className={styles.noteLabel}>Good to know</span>
              {section.note}
            </p>
          )}
        </section>
      ))}

      <section className={styles.cta}>
        <h2>Still stuck?</h2>
        <p>
          Open <strong>Help &amp; Support</strong> in the More menu and tell
          us what happened. You can also read the{" "}
          <a href="/privacy">Privacy Policy</a> and{" "}
          <a href="/terms">Terms of Service</a> at any time.
        </p>
      </section>
    </main>
  );
}

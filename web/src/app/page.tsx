import Link from "next/link";
import "./public-home.css";

export const metadata = {
  title: "Brahma — YouTube Creation & Growth Workspace",
  description:
    "Brahma is a YouTube creation and growth workspace with a Video Explorer that adds no ads around its embedded player, a custom Shorts feed you describe in your own words, trend research, AI-assisted production, and channel analytics.",
  alternates: {
    canonical: "/",
  },
};

const features = [
  {
    title: "Video Explorer, with no added ads",
    description:
      "Watch YouTube inside Brahma in an embedded player, with no ads added by Brahma. Search videos, channels, and playlists, refresh for a fresh feed, and keep scrolling. Videos you have seen are remembered and kept out of fresh feeds while new ones are available.",
  },
  {
    title: "A Shorts feed you describe",
    description:
      "Write the type of Shorts you want, like funny cricket moments, and your feed becomes exactly that. Full-screen swipe, instant autoplay with sound, auto-next, and fresh Shorts loaded as you scroll. When new Shorts run low, earlier ones may return so the feed never sits empty.",
  },
  {
    title: "Find your next idea",
    description:
      "Explore trends made for your channel's country and topic, plus global and regional charts, to plan content with a clearer direction.",
  },
  {
    title: "Build content in one workspace",
    description:
      "Go from idea to script, voiceover, visuals, thumbnail, and rendered video in AI Studio. You review everything before anything is published to your channel.",
  },
  {
    title: "Saved, notes, and favourite channels",
    description:
      "Save videos and playlists, rename and reorder them, take notes at exact moments in a video, resume half-watched videos, and follow favourite channels for their latest uploads.",
  },
  {
    title: "Learn from channel performance",
    description:
      "Growth and Analytics turn your channel numbers into a clear next step, so every upload teaches you what to make next.",
  },
];

export default function PublicHomePage() {
  return (
    <main className="publicHome">
      <header className="publicNav">
        <Link className="publicBrand" href="/" aria-label="Brahma home">
          <img className="publicBrandMark" src="/icons/icon-192.png?v=4" alt="" width={34} height={34} aria-hidden="true" />
          <span className="publicBrandName">BRAHMA</span>
        </Link>
        <nav className="publicNavLinks" aria-label="Main navigation">
          <a href="#features">Features</a>
          <a href="#explorer">Video Explorer</a>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link className="publicNavCta" href="/login">Sign in <span aria-hidden="true">↗</span></Link>
        </nav>
      </header>

      <section className="publicHero">
        <div className="publicHeroGlow publicHeroGlowOne" aria-hidden="true" />
        <div className="publicHeroGlow publicHeroGlowTwo" aria-hidden="true" />
        <div className="publicHeroContent">
          <div className="publicEyebrow"><span className="publicStatusDot" /> YOUR YOUTUBE WORKSPACE</div>
          <h1>From video idea<br />to <span>smarter growth.</span></h1>
          <p className="publicHeroText">
            Watch YouTube in an embedded player with no ads added by Brahma, build a Shorts feed in your own words, spot trends,
            and create your next video — all in one workspace made for creators.
          </p>
          <div className="publicHeroActions">
            <Link className="publicButton publicButtonPrimary" href="/login">Open Brahma <span aria-hidden="true">→</span></Link>
            <a className="publicButton publicButtonSecondary" href="#features">Explore features</a>
          </div>
          <p className="publicHeroNote">No ads added by Brahma in the Video Explorer. Your feed, your words.</p>
        </div>
        <div className="publicProductPreview" aria-label="Illustration of the Brahma workspace">
          <div className="publicPreviewTop">
            <div className="publicPreviewDots"><i /><i /><i /></div>
            <span>brahma / workspace</span>
            <span className="publicPreviewLive"><b /> WORKSPACE</span>
          </div>
          <div className="publicPreviewBody">
            <aside className="publicPreviewSidebar">
              <div className="publicPreviewMiniBrand"><img className="publicMiniMark" src="/icons/icon-192.png?v=4" alt="" width={23} height={23} aria-hidden="true" /><span>BRAHMA</span></div>
              <div className="publicPreviewNavItem active"><span>⌂</span> Overview</div>
              <div className="publicPreviewNavItem"><span>◈</span> AI Providers</div>
              <div className="publicPreviewNavItem"><span>▤</span> Video Explorer</div>
              <div className="publicPreviewNavItem"><span>✦</span> Shorts Feed</div>
              <div className="publicPreviewNavItem"><span>↗</span> Growth</div>
            </aside>
            <div className="publicPreviewMain">
              <div className="publicPreviewGreeting">YOUR CREATOR WORKSPACE</div>
              <h2>Make your next video count.</h2>
              <p>Research, create, and learn from every upload.</p>
              <div className="publicPreviewCards">
                <div className="publicPreviewCard"><span className="previewIcon violet">✦</span><small>CUSTOM SHORTS FEED</small><strong>Describe it, watch it</strong><div className="previewLine long" /><div className="previewLine short" /></div>
                <div className="publicPreviewCard"><span className="previewIcon blue">▣</span><small>VIDEO EXPLORER</small><strong>Clean player, fresh feed</strong><div className="previewLine long" /><div className="previewLine medium" /></div>
                <div className="publicPreviewCard publicPreviewWide"><span className="previewIcon green">↗</span><small>CHANNEL INSIGHTS</small><strong>Turn signals into your next step</strong><div className="previewChart"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div></div>
              </div>
            </div>
          </div>
        </div>
        <div className="publicHeroFoot"><span>RESEARCH</span><i /> <span>CREATE</span><i /> <span>IMPROVE</span><span className="publicFootRight">BUILT FOR THE CREATOR WORKFLOW</span></div>
      </section>

      <section className="publicFeatures" id="features">
        <div className="publicSectionIntro">
          <span className="publicSectionKicker">THE WORKFLOW</span>
          <h2>Everything starts with<br /><span>a better next step.</span></h2>
          <p>Move from scattered tools to a connected workflow for planning, producing, and improving YouTube content.</p>
        </div>
        <div className="publicFeatureGrid">
          {features.map((feature) => (
            <article className="publicFeatureCard" key={feature.title}>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
              <span className="publicFeatureArrow" aria-hidden="true">↗</span>
            </article>
          ))}
        </div>
      </section>


      <section className="publicExplorer" id="explorer">
        <div className="publicSectionIntro">
          <span className="publicSectionKicker">VIDEO EXPLORER</span>
          <h2>Watch without added ads.<br /><span>Scroll fresh, not repeated.</span></h2>
          <p>
            The Explorer is a complete watching space inside Brahma. Brahma
            adds no ads around the embedded player, fresh videos keep loading
            as you scroll, and what you have already seen is kept out of fresh
            feeds while new videos are available.
          </p>
        </div>
        <div className="publicExplorerGrid">
          <article>
            <h3>No ads added by Brahma</h3>
            <p>Videos and Shorts play in the embedded player with nothing added around them by Brahma, so your watching is not interrupted by Brahma ads.</p>
          </article>
          <article>
            <h3>Your custom Shorts feed</h3>
            <p>Tap Make your feed, write what you want to watch in plain words, and the Shorts feed rebuilds around it — saved for you, every time you return.</p>
          </article>
          <article>
            <h3>Fresh, not repeated</h3>
            <p>Refresh brings new videos, scrolling loads more, and seen videos and Shorts are remembered so repeats stay rare. If fresh supply runs low, earlier videos may return instead of an empty screen.</p>
          </article>
          <article>
            <h3>A player that keeps up</h3>
            <p>Fullscreen, theater mode, speed and quality controls, lock, share to any app, and a floating mini player while you move around Brahma.</p>
          </article>
          <article>
            <h3>Notes at exact moments</h3>
            <p>Save a note at any second of a video and jump straight back to it later from your Notes tab.</p>
          </article>
          <article>
            <h3>Works on every phone</h3>
            <p>Install Brahma on your home screen on iPhone or Android for a full-screen, app-like experience.</p>
          </article>
        </div>
      </section>

      <section className="publicClosing">
        <div>
          <span className="publicSectionKicker">READY WHEN YOU ARE</span>
          <h2>Bring your next idea<br />into focus.</h2>
          <p>
            Watching in the Video Explorer needs no provider keys. AI
            creation runs on your own provider connections: connect and turn
            on one provider each for text, thumbnail image, and stock footage
            in AI Providers to unlock Trends, AI Studio, and Growth. Free
            provider options are listed there.
          </p>
        </div>
        <Link className="publicButton publicButtonLight" href="/login">Sign in to Brahma <span aria-hidden="true">→</span></Link>
      </section>

      <footer className="publicFooter">
        <Link className="publicBrand" href="/" aria-label="Brahma home">
          <img className="publicBrandMark" src="/icons/icon-192.png?v=4" alt="" width={34} height={34} aria-hidden="true" />
          <span className="publicBrandName">BRAHMA</span>
        </Link>
        <p>Tools for a more thoughtful YouTube workflow.</p>
        <div className="publicFooterLinks">
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/terms">Terms of Service</Link>
          <a href="mailto:automationhubbrahma@gmail.com">Contact support</a>
        </div>
        <span className="publicCopyright">© {new Date().getFullYear()} Brahma</span>
      </footer>
    </main>
  );
}

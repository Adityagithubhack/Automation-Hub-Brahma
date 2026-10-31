import Link from "next/link";
import "./public-home.css";

export const metadata = {
  title: "Brahma — YouTube Creation & Growth Workspace",
  description:
    "Brahma brings YouTube trend research, content planning, AI-assisted production, thumbnails, and channel growth tools into one workspace.",
  alternates: {
    canonical: "/",
  },
};

const features = [
  {
    number: "01",
    title: "Find your next idea",
    description:
      "Explore YouTube trends and emerging video opportunities to plan content with a clearer direction.",
  },
  {
    number: "02",
    title: "Build content in one workspace",
    description:
      "Organize video projects and use AI-assisted workflows for scripts, voiceovers, and visual assets.",
  },
  {
    number: "03",
    title: "Learn from channel performance",
    description:
      "Review channel analytics and performance signals to make more informed decisions about what to publish next.",
  },
  {
    number: "04",
    title: "Connect the tools you choose",
    description:
      "Manage supported AI providers and connected YouTube services from a single workspace.",
  },
];

export default function PublicHomePage() {
  return (
    <main className="publicHome">
      <header className="publicNav">
        <Link className="publicBrand" href="/" aria-label="Brahma home">
          <span className="publicBrandMark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="publicBrandName">BRAHMA</span>
        </Link>
        <nav className="publicNavLinks" aria-label="Main navigation">
          <a href="#features">Features</a>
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
            Brahma brings trend discovery, content production, and channel insights together
            so creators can plan their next move with more clarity.
          </p>
          <div className="publicHeroActions">
            <Link className="publicButton publicButtonPrimary" href="/login">Open Brahma <span aria-hidden="true">→</span></Link>
            <a className="publicButton publicButtonSecondary" href="#features">Explore features</a>
          </div>
          <p className="publicHeroNote">One workspace for your YouTube workflow.</p>
        </div>
        <div className="publicProductPreview" aria-label="Illustration of the Brahma workspace">
          <div className="publicPreviewTop">
            <div className="publicPreviewDots"><i /><i /><i /></div>
            <span>brahma / workspace</span>
            <span className="publicPreviewLive"><b /> WORKSPACE</span>
          </div>
          <div className="publicPreviewBody">
            <aside className="publicPreviewSidebar">
              <div className="publicPreviewMiniBrand"><span className="publicMiniMark">B</span><span>BRAHMA</span></div>
              <div className="publicPreviewNavItem active"><span>⌂</span> Overview</div>
              <div className="publicPreviewNavItem"><span>◈</span> AI Providers</div>
              <div className="publicPreviewNavItem"><span>▤</span> Video Studio</div>
              <div className="publicPreviewNavItem"><span>↗</span> Growth</div>
            </aside>
            <div className="publicPreviewMain">
              <div className="publicPreviewGreeting">YOUR CREATOR WORKSPACE</div>
              <h2>Make your next video count.</h2>
              <p>Research, create, and learn from every upload.</p>
              <div className="publicPreviewCards">
                <div className="publicPreviewCard"><span className="previewIcon violet">✦</span><small>IDEA DISCOVERY</small><strong>Find new angles</strong><div className="previewLine long" /><div className="previewLine short" /></div>
                <div className="publicPreviewCard"><span className="previewIcon blue">▣</span><small>CONTENT STUDIO</small><strong>Build a project</strong><div className="previewLine long" /><div className="previewLine medium" /></div>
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
            <article className="publicFeatureCard" key={feature.number}>
              <div className="publicFeatureNumber">{feature.number}</div>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
              <span className="publicFeatureArrow" aria-hidden="true">↗</span>
            </article>
          ))}
        </div>
      </section>

      <section className="publicClosing">
        <div>
          <span className="publicSectionKicker">READY WHEN YOU ARE</span>
          <h2>Bring your next idea<br />into focus.</h2>
        </div>
        <Link className="publicButton publicButtonLight" href="/login">Sign in to Brahma <span aria-hidden="true">→</span></Link>
      </section>

      <footer className="publicFooter">
        <Link className="publicBrand" href="/" aria-label="Brahma home">
          <span className="publicBrandMark" aria-hidden="true"><span /><span /><span /></span>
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

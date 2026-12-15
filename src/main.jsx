import React, { useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDown, ArrowRight, ArrowUpRight, Compass, Menu, MoonStar, Sun, Trees, X } from 'lucide-react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { site } from './content.js'
import './styles.css'

gsap.registerPlugin(ScrollTrigger)

const icons = { sun: Sun, trail: Compass, moon: MoonStar }

function Logo({ light = false }) {
  return (
    <a className={`logo ${light ? 'logo-light' : ''}`} href="#top" aria-label={`${site.name} home`}>
      <span className="logo-mark" aria-hidden="true"><Trees size={22} strokeWidth={1.35} /></span>
      <span>{site.name}</span>
    </a>
  )
}

function Landscape() {
  return (
    <div className="landscape" aria-label="Abstract illustration of a sunset over a mountainous landscape" role="img">
      <div className="landscape-grain" />
      <div className="sun-disc" />
      <div className="mountain mountain-back" />
      <div className="mountain mountain-mid" />
      <div className="mountain mountain-front" />
      <div className="landscape-line landscape-line-one" />
      <div className="landscape-line landscape-line-two" />
      <div className="landscape-caption"><span>THE GREAT OUTDOORS</span><span>IS CALLING ✳</span></div>
      <div className="scene-stamp" aria-hidden="true"><span>GOOD DAYS</span><Sun size={20} strokeWidth={1.2} /><span>OUTSIDE</span></div>
    </div>
  )
}

function App() {
  const root = useRef(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [heroStart, heroEnd] = site.heroTitle.split(' to ')
  const [storyStart, storyEnd] = site.philosophyTitle.split(' More ')
  const [closingStart, closingEnd] = site.closingTitle.split(' moments ')

  useLayoutEffect(() => {
    const context = gsap.context(() => {
      const motion = gsap.matchMedia()
      motion.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.hero-reveal', {
          y: 24,
          opacity: 0,
          duration: 1.3,
          stagger: 0.13,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        })
        gsap.from('.landscape', { y: 28, opacity: 0, duration: 1.8, delay: 0.2, ease: 'power2.out', clearProps: 'transform,opacity' })
        gsap.utils.toArray('.scroll-reveal').forEach((element) => {
          gsap.from(element, {
            y: 30,
            opacity: 0,
            duration: 1.3,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: { trigger: element, start: 'top 90%', once: true },
          })
        })
      })
      return () => motion.revert()
    }, root)
    return () => context.revert()
  }, [])

  const closeMenu = () => setMenuOpen(false)

  return (
    <div ref={root} id="top">
      <header className="site-header">
        <div className="header-inner">
          <Logo />
          <button className="menu-toggle" type="button" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} aria-controls="main-nav" onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
          <nav id="main-nav" className={menuOpen ? 'nav-open' : ''} aria-label="Main navigation">
            <a href="#our-story" onClick={closeMenu}>Our story</a>
            <a href="#the-experience" onClick={closeMenu}>The experience</a>
            <a className="nav-cta" href="#come-away" onClick={closeMenu}>Come away <ArrowUpRight size={15} /></a>
          </nav>
        </div>
      </header>

      <main>
        <section className="hero section-wrap" aria-labelledby="hero-heading">
          <div className="hero-copy">
            <p className="eyebrow hero-reveal"><span className="eyebrow-line" /> A DIFFERENT KIND OF EVERYDAY</p>
            <h1 id="hero-heading" className="hero-reveal">{heroStart}<br />to <em>{heroEnd}</em></h1>
            <p className="hero-description hero-reveal">{site.heroDescription}</p>
            <div className="hero-actions hero-reveal">
              <a className="button button-dark" href="#the-experience">Explore the experience <ArrowUpRight size={17} /></a>
              <span className="hero-note">TAKE THE SCENIC ROUTE <span>↗</span></span>
            </div>
          </div>
          <div className="hero-art"><Landscape /><span className="art-side-note">A LITTLE SPACE TO JUST BE · EST. FOR THE WANDERERS</span></div>
          <a className="scroll-cue hero-reveal" href="#our-story"><span><ArrowDown size={16} /></span> SCROLL TO UNWIND</a>
          <span className="hero-index">01 / 03</span>
        </section>

        <section className="story-section" id="our-story">
          <div className="ticker" aria-hidden="true"><div>LESS SCREEN TIME <span>✳</span> MORE GREEN TIME <span>✳</span> GOOD DAYS OUTSIDE <span>✳</span> LESS SCREEN TIME <span>✳</span> MORE GREEN TIME <span>✳</span> GOOD DAYS OUTSIDE <span>✳</span></div></div>
          <div className="story section-wrap">
            <div className="story-intro scroll-reveal">
              <p className="eyebrow"><span className="eyebrow-line" /> A NOTE FROM US</p>
              <h2>{storyStart}<br /><em>More {storyEnd}</em></h2>
            </div>
            <div className="story-copy scroll-reveal">
              <span className="asterisk">✳</span>
              <p>{site.philosophyDescription}</p>
              <a className="text-link" href="#the-experience">A FEELING WORTH FINDING <ArrowRight size={16} /></a>
            </div>
          </div>
        </section>

        <section className="experience" id="the-experience">
          <div className="section-wrap">
            <div className="experience-heading scroll-reveal">
              <div><p className="eyebrow"><span className="eyebrow-line" /> THE SIMPLE THINGS</p><h2>Made for <em>being.</em></h2></div>
              <p>Nothing on the agenda.<br />Everything to look forward to.</p>
            </div>
            <div className="experience-grid">
              {site.experiences.map((item) => {
                const Icon = icons[item.icon]
                return <article className="experience-card scroll-reveal" key={item.number}>
                  <div className="card-top"><span>{item.number} / 03</span><Icon size={28} strokeWidth={1.1} /></div>
                  <div><h3>{item.title}</h3><p>{item.description}</p></div>
                  <span className="card-arrow"><ArrowUpRight size={17} /></span>
                </article>
              })}
            </div>
          </div>
        </section>

        <section className="closing" id="come-away">
          <div className="closing-inner scroll-reveal">
            <p className="eyebrow">A LITTLE REMINDER FOR YOU</p>
            <h2>{closingStart}<br /><em>moments {closingEnd}</em></h2>
            <p>{site.closingDescription}</p>
            <a href="#top" className="button button-light">Back to the beginning <ArrowUpRight size={17} /></a>
          </div>
          <span className="closing-orbit orbit-one" aria-hidden="true" /><span className="closing-orbit orbit-two" aria-hidden="true" />
        </section>
      </main>
      <footer className="footer">
        <div className="section-wrap footer-inner"><Logo light /><p>FOR THE WANDERERS, THE WONDERERS,<br />AND EVERYONE IN BETWEEN.</p><a href="#top">BACK TO TOP ↑</a></div>
        <div className="section-wrap footer-bottom"><span>© {new Date().getFullYear()} {site.name.toLocaleUpperCase()}</span><span>MADE FOR SLOWER DAYS ✳</span></div>
      </footer>
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)

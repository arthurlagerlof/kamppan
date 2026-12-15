import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight } from 'lucide-react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { location, site } from './content.js'
import './styles.css'

gsap.registerPlugin(ScrollTrigger)

const publicImages = Object.keys(import.meta.glob('/public/images/*.{jpg,jpeg,png,webp,avif,gif}'))
  .sort()
  .map((path) => ({
    src: path.replace(/^\/public/, ''),
    alt: `Photo: ${path.split('/').pop().replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')}`,
  }))

function App() {
  const root = useRef(null)
  const storyVideo = useRef(null)
  const [storyStart, ...storyEnd] = site.philosophyTitle.split(' ')

  useEffect(() => {
    const video = storyVideo.current
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let observer

    const updateObserver = () => {
      observer?.disconnect()
      if (motion.matches) {
        video.pause()
        return
      }
      observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) {
          video.play().catch((error) => {
            if (error.name !== 'AbortError') console.warn('Could not autoplay the story video:', error)
          })
        } else {
          video.pause()
        }
      })
      observer.observe(video)
    }

    updateObserver()
    motion.addEventListener('change', updateObserver)
    return () => {
      observer?.disconnect()
      motion.removeEventListener('change', updateObserver)
      video.pause()
    }
  }, [])

  useLayoutEffect(() => {
    const context = gsap.context(() => {
      const motion = gsap.matchMedia()
      motion.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(root.current, {
          '--sky-start': '#ad7458',
          '--sky-middle': '#c59170',
          '--sky-end': '#dbb395',
          '--story-bg': '#f7f2e9',
          '--experience-bg': '#454d5b',
          '--footer-bg': '#303b47',
        }, {
          '--sky-start': '#283951',
          '--sky-middle': '#465672',
          '--sky-end': '#697b94',
          '--story-bg': '#aebfca',
          '--experience-bg': '#101d2c',
          '--footer-bg': '#091521',
          ease: 'none',
          scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom bottom', scrub: true },
        })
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
        const sunset = gsap.timeline({
          defaults: { duration: 2.5, ease: 'power1.inOut' },
          scrollTrigger: { trigger: '.story-section', start: 'top 95%', end: () => ScrollTrigger.maxScroll(window), toggleActions: 'play none none reverse', invalidateOnRefresh: true },
        })
        sunset.to('.closing-sun', {
          y: () => root.current.querySelector('.closing').offsetHeight * 0.8,
        }, 0)
        sunset.to('.story-background', {
          top: '0%',
        }, 0)
        sunset.from('.story-intro, .story-copy', {
          y: 30,
          opacity: 0,
          duration: 1.25,
          ease: 'power2.out',
          immediateRender: true,
        }, 1.25)
        sunset.from(storyVideo.current, {
          y: 50,
          opacity: 0,
          duration: 1.25,
          ease: 'power2.out',
          immediateRender: true,
        }, 1.25)
        gsap.to('.closing-mountain-back', {
          y: () => root.current.querySelector('.closing').offsetHeight * 0.43 * 0.24,
          scrollTrigger: { trigger: '.closing', start: 'top top', end: 'bottom top', scrub: 1.2, invalidateOnRefresh: true },
        })
        gsap.to('.closing-mountain-mid', {
          y: () => root.current.querySelector('.closing').offsetHeight * 0.32 * 0.38,
          scrollTrigger: { trigger: '.closing', start: 'top top', end: 'bottom top', scrub: 1, invalidateOnRefresh: true },
        })
        gsap.to('.closing-mountain-front', {
          y: () => root.current.querySelector('.closing').offsetHeight * 0.21 * 0.58,
          scrollTrigger: { trigger: '.closing', start: 'top top', end: 'bottom top', scrub: 0.8, invalidateOnRefresh: true },
        })
      })
      return () => motion.revert()
    }, root)
    return () => context.revert()
  }, [])

  return (
    <div ref={root} id="top">
      <main>
        <div className="intro-landscape">
          <span className="closing-sun" aria-hidden="true" />
          <span className="closing-mountain closing-mountain-back" aria-hidden="true" />
          <span className="closing-mountain closing-mountain-mid" aria-hidden="true" />
          <span className="closing-mountain closing-mountain-front" aria-hidden="true" />
          <section className="closing" id="come-away" aria-labelledby="come-away-heading">
            <div className="closing-inner scroll-reveal">
              <h1 id="come-away-heading">{site.heroTitle}</h1>
            </div>
          </section>

          <section className="story-section" id="our-story">
            <div className="story-background" aria-hidden="true" />
            <div className="story section-wrap">
              <div>
                <div className="story-intro">
                  <h2>{storyStart}<br /><em>{storyEnd.join(' ')}</em></h2>
                </div>
                <div className="story-copy">
                  <p>{site.philosophyDescription}</p>
                  <a className="text-link story-link" href="#the-experience">{site.experienceTitle} <ArrowRight size={16} aria-hidden="true" /></a>
                </div>
              </div>
              <video ref={storyVideo} className="story-video" controls muted preload="metadata" playsInline aria-label={site.videoLabel}>
                <source src="/videos/swimming_makarla.mp4" type="video/mp4" />
                Your browser does not support video playback.
              </video>
            </div>
          </section>
        </div>

        <section className="location" id="location" aria-labelledby="location-heading">
          <div className="section-wrap location-inner">
            <div className="location-copy">
              <h2 id="location-heading">{location.title}</h2>
              <p>{location.address}<br />{location.coordinates}</p>
              <a className="text-link location-link" href={location.mapUrl} target="_blank" rel="noopener noreferrer">
                {location.mapLinkLabel} <ArrowRight size={16} aria-hidden="true" />
              </a>
            </div>
            <figure className="location-map">
              <iframe
                title={`Map of ${location.address}`}
                src={location.embedUrl}
                loading="lazy"
              />
              <figcaption>
                Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>
              </figcaption>
            </figure>
          </div>
        </section>

        <Gallery />

      </main>
      <footer className="footer">
        <div className="section-wrap footer-inner"><p>{site.footerFirst}<br />{site.footerLast}</p></div>
        <div className="section-wrap footer-bottom"><span>© {new Date().getFullYear()} {site.name.toLocaleUpperCase()}</span></div>
      </footer>
    </div>
  )
}

function Gallery() {
  const [password, setPassword] = useState('')
  const [images, setImages] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const section = useRef(null)
  const heading = useRef(null)
  const form = useRef(null)
  const unlockOrigin = useRef(null)

  async function loadImages(animate = false) {
    const response = await fetch('/api/gallery/images')
    if (response.status === 401 && !animate) return
    if (!response.ok) throw new Error('The gallery could not be loaded. Please try again later.')
    const result = await response.json()
    if (animate) {
      const title = heading.current.getBoundingClientRect()
      const lockForm = form.current.getBoundingClientRect()
      unlockOrigin.current = {
        title: { left: title.left, top: title.top },
        x: lockForm.left + lockForm.width / 2,
        y: lockForm.top + lockForm.height / 2,
      }
    }
    setImages(result.images)
  }

  React.useEffect(() => {
    loadImages().catch((err) => setError(err.message))
  }, [])

  useLayoutEffect(() => {
    ScrollTrigger.refresh()
    const origin = unlockOrigin.current
    unlockOrigin.current = null
    if (!origin || images === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const context = gsap.context(() => {
      const title = heading.current
      const titleRect = title.getBoundingClientRect()
      const frames = gsap.utils.toArray('.gallery-frame', section.current)
      const positions = frames.map((frame, index) => {
        const rect = frame.getBoundingClientRect()
        const angle = (index / Math.max(frames.length, 1)) * Math.PI * 2 - Math.PI / 2
        const distance = Math.hypot(window.innerWidth, window.innerHeight) * (0.2 + 1.05 * index / Math.max(frames.length - 1, 1))
        return {
          x: origin.x - (rect.left + rect.width / 2),
          y: origin.y - (rect.top + rect.height / 2),
          spreadX: Math.cos(angle) * distance,
          spreadY: Math.sin(angle) * distance,
          rotation: (index % 2 ? 1 : -1) * (8 + (index % 4) * 4),
        }
      })
      const timeline = gsap.timeline()
      timeline.from(title, { x: origin.title.left - titleRect.left, y: origin.title.top - titleRect.top, duration: 1.6, ease: 'power2.inOut', clearProps: 'transform' }, 0)
      timeline.set(frames, { x: (i) => positions[i].x, y: (i) => positions[i].y, scale: 0.18, opacity: 0 }, 0)
      timeline.to(frames, { x: (i) => positions[i].x + positions[i].spreadX, y: (i) => positions[i].y + positions[i].spreadY, rotation: (i) => positions[i].rotation, scale: 0.7, opacity: 1, duration: 0.7, ease: 'power2.out' }, 0)
      timeline.to(frames, { x: 0, y: 0, rotation: 0, scale: 1, duration: 1, ease: 'power2.inOut', clearProps: 'transform,opacity' }, 0.7)
    }, section)
    return () => context.revert()
  }, [images])

  async function unlock(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/gallery/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      if (!response.ok) {
        const messages = { 401: 'Incorrect password.', 429: 'Too many attempts. Please try again in a minute.' }
        throw new Error(messages[response.status] || 'The gallery is unavailable. Please try again later.')
      }
      setPassword('')
      await loadImages(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function lock() {
    try {
      const response = await fetch('/api/gallery/session', { method: 'DELETE' })
      if (!response.ok) throw new Error('Could not lock the gallery. Please try again.')
      setImages(null)
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <section ref={section} className={`experience${images === null ? ' experience-locked' : ''}`} id="the-experience" aria-labelledby="gallery-heading">
      <div className="gallery-preload" aria-hidden="true">
        {publicImages.map(({ src }) => <img key={src} src={src} alt="" decoding="async" />)}
      </div>
      <div className={`section-wrap${images === null ? ' gallery-centered' : ''}`}>
        <h2 ref={heading} id="gallery-heading">{site.experienceTitle}</h2>
        {images === null ? (
          <form ref={form} className="gallery-form" onSubmit={unlock}>
            <p>{site.galleryPrompt}</p>
            <label htmlFor="gallery-password">Gallery password</label>
            <input id="gallery-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required maxLength={1024} />
            <button className="button button-dark" disabled={busy}>{busy ? 'Unlocking…' : 'Unlock gallery'} <ArrowRight size={16} /></button>
          </form>
        ) : (
          <>
            <div className="gallery-toolbar"><p>{images.length || publicImages.length ? 'A glimpse of the good days.' : 'No images in the gallery yet.'}</p><button className="text-link gallery-lock" type="button" onClick={lock}>LOCK GALLERY</button></div>
            <div className="gallery-grid">
              {publicImages.map(({ src, alt }) => <div className="gallery-frame" key={src}><img src={src} alt={alt} /></div>)}
              {images.map(({ id, delivery_type }, index) => <div className="gallery-frame" key={`${delivery_type}-${id}`}><img src={`/api/gallery/images/${id}?delivery_type=${delivery_type}`} alt={`Gallery image ${index + 1}`} loading="lazy" /></div>)}
            </div>
          </>
        )}
        {error && <p className="gallery-error" role="alert">{error}</p>}
      </div>
    </section>
  )
}

createRoot(document.getElementById('root')).render(<App />)

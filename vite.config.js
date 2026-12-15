import { defineConfig } from 'vite'
import { location, site } from './src/content.js'

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character])
}

export default defineConfig({
  plugins: [{
    name: 'site-content',
    transformIndexHtml(html) {
      const values = {
        SITE_TITLE: site.title,
        SITE_DESCRIPTION: site.description,
        SITE_URL: `${site.url}/`,
        SITE_NAME: site.name,
        HERO_TITLE: site.heroTitle,
        STORY_TITLE: site.philosophyTitle,
        EXPERIENCE_TITLE: site.experienceTitle,
        GALLERY_PROMPT: site.galleryPrompt,
        VIDEO_LABEL: site.videoLabel,
        LOCATION_TITLE: location.title,
        LOCATION_ADDRESS: location.address,
        LOCATION_COORDINATES: location.coordinates,
        LOCATION_MAP_URL: location.mapUrl,
        LOCATION_MAP_LABEL: location.mapLinkLabel,
      }
      return html.replace(/__([A-Z_]+)__/g, (placeholder, key) => {
        if (!Object.hasOwn(values, key)) throw new Error(`Unknown site content placeholder: ${placeholder}`)
        return escapeHtml(values[key])
      })
    },
  }],
  server: {
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})

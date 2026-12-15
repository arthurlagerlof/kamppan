export const site = {
  name: 'Kämppän',
  url: 'https://kamppan.netlify.app',
  title: 'Kämppän',
  description: 'An invitation to slow down, settle in, and feel at home outdoors.',
  heroTitle: 'fresh air looks good on you.',
  philosophyTitle: 'Huss huss huss',
  experienceTitle: 'The experience',
  galleryPrompt: 'Enter the shared password to see the gallery.',
  videoLabel: 'Swimming at Makarla',
  footerFirst: 'FOR THE WANDERERS, THE WONDERERS,',
  footerLast: 'AND EVERYONE IN BETWEEN.',
}

const latitude = 60 + 25 / 60 + 50.5 / 3600
const longitude = 22 + 32 / 60 + 58.2 / 3600
const lat = latitude.toFixed(7)
const lon = longitude.toFixed(7)
const bounds = [longitude - 0.012, latitude - 0.0045, longitude + 0.012, latitude + 0.0045]
  .map((value) => value.toFixed(7)).join(',')

export const location = {
  title: 'Find us',
  address: 'Vanhamakarlantie, Piikkiö, Finland',
  coordinates: `${lat}° N, ${lon}° E`,
  mapUrl: 'https://maps.app.goo.gl/7PMotJEavknFL7p9A',
  mapLinkLabel: 'Open in Google Maps',
  embedUrl: `https://www.openstreetmap.org/export/embed.html?bbox=${bounds}&layer=mapnik&marker=${lat}%2C${lon}`,
}

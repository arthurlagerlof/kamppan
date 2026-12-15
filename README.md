# Kämppän

A React camping concept site with slow GSAP animations. The landscape is CSS artwork; add future photography to `public/images/`.

## Development

```sh
npm install
npm run dev
```

Run `npm run build` for a production build and `npm run preview` to preview it locally. The dev and build scripts generate the Markdown page, agent indexes, robots.txt, and sitemap from the shared site content. The sitemap lists the single public page, and robots.txt allows indexing and states the site's AI content preferences. Page metadata and the initial HTML use the same content. Netlify serves the home page as Markdown when requested; Vite's local preview does not run the Netlify edge function. Booking functionality is not configured.

The location section embeds OpenStreetMap, which loads from OpenStreetMap's servers. Its address and coordinates are defined in `src/content.js`.

## Backend

Create and activate a Python virtual environment, then install and start the API:

```sh
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --reload
```

The test endpoint is `GET http://127.0.0.1:8000/api/health`; interactive API documentation is available at `http://127.0.0.1:8000/docs`. The frontend uses this API for the protected gallery.

To run the backend test:

```sh
python -m pip install -r backend/requirements-dev.txt
python -m pytest backend/tests
```

## Protected gallery

The gallery is in the home page's experience section and displays images from `public/images/` alongside Cloudinary images with `authenticated` or `upload` delivery whose public IDs start with the configured prefix. Local public images are preloaded and **accessible without the gallery password**, even while the gallery is locked. **Public `upload` images remain accessible through their Cloudinary URLs without the gallery password.** Use authenticated delivery if the images need to be private, and test old URLs in a private browser; previously public URLs and caches may need invalidation.

For local development, create `backend/.env` (do not commit it):

```env
CLOUDINARY_URL=cloudinary://your_api_key:your_api_secret@your_cloud_name
GALLERY_PASSWORD=replace_with_a_long_random_shared_password
CLOUDINARY_GALLERY_PREFIX=images
GALLERY_INSECURE_LOCAL_COOKIE=1
```

The prefix is a Cloudinary **public ID prefix**, not necessarily a Media Library folder. For example, `gallery` includes `gallery/photo`, not `gallery2/photo`. Set `CLOUDINARY_GALLERY_PREFIX=` to an explicitly empty value for root-level public IDs such as `photo`; this excludes IDs containing `/`. A missing prefix variable is an error. Configure these values in Render's Environment settings in production, except `GALLERY_INSECURE_LOCAL_COOKIE`, which must be omitted. Never put secrets in Vite environment variables. The API reads `backend/.env` locally and actual environment variables take precedence.

Run the backend on port 8000 and `npm run dev`; Vite proxies `/api` to the backend. In production, `netlify.toml` proxies `/api/*` to `https://kamppan.onrender.com/api/*` on the same HTTPS origin, so browser CORS configuration is unnecessary. Deploy the site on Netlify and verify `/api/health`, then unlock and lock the gallery to check cookie handling. Netlify proxy requests time out after 26 seconds. Update the proxy destination in `netlify.toml` and the canonical site URL in `src/content.js` if either service moves.

The backend fetches images and sends the bytes to the browser; it never exposes signed Cloudinary URLs. Authorized visitors can still save or share images. Login throttling is in-memory and per process, so production deployments should add shared rate limiting at the edge, especially when using multiple instances. Cloudinary Admin API calls are made for gallery listing and each image; usage and bandwidth limits apply.

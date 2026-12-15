# Kämppän

A React camping concept site with slow GSAP animations. The landscape is CSS artwork; add future photography to `public/images/`.

## Development

```sh
npm install
npm run dev
```

Run `npm run build` for a production build and `npm run preview` to preview it locally. The dev and build scripts generate a Markdown page and `llms.txt` from the shared site content. Hosting-specific Markdown content negotiation and booking functionality are not configured.

## Backend

Create and activate a Python virtual environment, then install and start the API:

```sh
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --reload
```

The test endpoint is `GET http://127.0.0.1:8000/api/health`; interactive API documentation is available at `http://127.0.0.1:8000/docs`. The API is independent of the frontend for now.

To run the backend test:

```sh
python -m pip install -r backend/requirements-dev.txt
python -m pytest backend/tests
```

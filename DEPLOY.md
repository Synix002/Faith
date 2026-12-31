# Itgel · Render preview

Upload the contents of this folder to the repository root, including dist/ and config.cjs. Do not upload private.sqlite, private keys, .env, runtime/, uploads/ or node_modules/. Keep existing private data on your computer.

Render → New → Web Service → connect the GitHub repository. Branch main, Node, empty root directory, build command npm ci, start command npm start, health check /healthz. Use the default onrender.com hostname. Render supplies PORT and RENDER_EXTERNAL_URL. The free preview has a fresh, temporary database. Registration remains disabled until configured.

Before real registration, use a single paid instance with a persistent disk at /var/data and set ITGEL_DATA_DIR=/var/data. Configure the exact HTTPS origin in Google Cloud, then set GOOGLE_CLIENT_ID on Render. Redeploy. In the service shell, node identity.cjs generates one invitation. Store an encrypted backup of the data directory including private.sqlite.mailkey. Test restores before relying on this service. The current in-memory sessions are lost on restart. This preview has not been production audited or load tested.

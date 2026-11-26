const { NodeSSH } = require('node-ssh');
const path = require('path');

const CONFIG = {
  host: process.env.VPS_HOST || '',
  port: parseInt(process.env.VPS_PORT || '22', 10),
  username: process.env.VPS_USER || 'ubuntu',
  password: process.env.VPS_PASSWORD || '',
  privateKeyPath: process.env.VPS_SSH_KEY_PATH || '',
  domain: process.env.SITE_DOMAIN || 'xhare.cc',
  downDomain: process.env.DOWN_DOMAIN || 'down.xhare.cc',
  sslEmail: process.env.SSL_EMAIL || 'admin@xhare.cc',
  remoteDir: '/home/ubuntu/xhare',
  remoteDownDir: '/home/ubuntu/xhare-downloader',
  webPort: 3800,
  apiPort: 3801,
  downPort: 3802,
};

const NGINX_XHARE_CONF = `
limit_req_zone $binary_remote_addr zone=xhare_limit:10m rate=30r/s;

server {
    listen 80;
    listen [::]:80;
    server_name ${CONFIG.domain} www.${CONFIG.domain};

    client_max_body_size 100M;

    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;

    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_comp_level 6;
    gzip_types text/plain text/css text/xml application/json application/javascript application/rss+xml font/truetype font/opentype application/vnd.ms-fontobject image/svg+xml;

    location /api/ {
        limit_req zone=xhare_limit burst=50 nodelay;
        proxy_pass http://127.0.0.1:${CONFIG.apiPort};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 120s;
    }

    location / {
        proxy_pass http://127.0.0.1:${CONFIG.webPort};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
`;

const NGINX_DOWN_CONF = `
server {
    listen 80;
    listen [::]:80;
    server_name ${CONFIG.downDomain};

    client_max_body_size 500M;

    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    location / {
        proxy_pass http://127.0.0.1:${CONFIG.downPort};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }
}
`;

const PM2_ECOSYSTEM = `
module.exports = {
  apps: [
    {
      name: 'xhare-web',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p ${CONFIG.webPort}',
      cwd: '${CONFIG.remoteDir}/apps/web',
      env: {
        NODE_ENV: 'production',
        PORT: ${CONFIG.webPort},
      },
      max_memory_restart: '600M',
    },
    {
      name: 'xhare-downloader',
      script: '${CONFIG.remoteDownDir}/venv/bin/uvicorn',
      args: 'web_downloader_app:app --host 127.0.0.1 --port ${CONFIG.downPort} --workers 2',
      cwd: '${CONFIG.remoteDownDir}',
      interpreter: 'none',
      env: {
        PYTHONUNBUFFERED: '1',
      },
      max_memory_restart: '600M',
    },
  ],
};
`;

async function main() {
  if (!CONFIG.host || (!CONFIG.password && !CONFIG.privateKeyPath)) {
    throw new Error('Set VPS_HOST and VPS_SSH_KEY_PATH (or VPS_PASSWORD) before running.');
  }
  const ssh = new NodeSSH();
  console.log(`[1/7] Connecting to VPS at ${CONFIG.host}...`);
  await ssh.connect({
    host: CONFIG.host,
    port: CONFIG.port,
    username: CONFIG.username,
    ...(CONFIG.privateKeyPath ? { privateKeyPath: CONFIG.privateKeyPath } : { password: CONFIG.password, tryKeyboard: true }),
    readyTimeout: 30000,
  });

  console.log('[2/7] Creating remote directories...');
  await ssh.execCommand(`mkdir -p ${CONFIG.remoteDir} ${CONFIG.remoteDownDir}`);

  console.log('[3/7] Uploading XHARE source and downloader archives...');
  const xhareTar = path.join(__dirname, 'xhare_source.tar.gz');
  const downTar = path.join(__dirname, 'downloader.tar.gz');
  await ssh.putFile(xhareTar, '/home/ubuntu/xhare_source.tar.gz');
  await ssh.putFile(downTar, '/home/ubuntu/downloader.tar.gz');

  await ssh.execCommand(`cd ${CONFIG.remoteDir} && tar -xzf /home/ubuntu/xhare_source.tar.gz && rm -f /home/ubuntu/xhare_source.tar.gz`);
  await ssh.execCommand(`cd ${CONFIG.remoteDownDir} && tar -xzf /home/ubuntu/downloader.tar.gz && rm -f /home/ubuntu/downloader.tar.gz`);

  await ssh.execCommand(`cat << 'EOF' > ${CONFIG.remoteDir}/ecosystem.config.cjs\n${PM2_ECOSYSTEM}\nEOF`);

  console.log('[4/7] Setting up Python virtual environment...');
  await ssh.execCommand(`cd ${CONFIG.remoteDownDir} && ([ -d "venv" ] || python3 -m venv venv) && ./venv/bin/pip install --upgrade pip && ./venv/bin/pip install -r requirements.txt`);

  console.log('[5/7] Installing dependencies and building XHARE web...');
  await ssh.execCommand(`export PATH=$PATH:/usr/local/bin:~/.nvm/versions/node/$(ls ~/.nvm/versions/node 2>/dev/null | tail -n 1)/bin; cd ${CONFIG.remoteDir} && pnpm install --frozen-lockfile=false && pnpm --filter @xhare/web build`);

  console.log('[6/7] Configuring Nginx...');
  await ssh.execCommand(`echo "${Buffer.from(NGINX_XHARE_CONF).toString('base64')}" | base64 -d | sudo tee /etc/nginx/sites-available/${CONFIG.domain} > /dev/null`);
  await ssh.execCommand(`echo "${Buffer.from(NGINX_DOWN_CONF).toString('base64')}" | base64 -d | sudo tee /etc/nginx/sites-available/${CONFIG.downDomain} > /dev/null`);
  await ssh.execCommand(`sudo ln -sf /etc/nginx/sites-available/${CONFIG.domain} /etc/nginx/sites-enabled/${CONFIG.domain}`);
  await ssh.execCommand(`sudo ln -sf /etc/nginx/sites-available/${CONFIG.downDomain} /etc/nginx/sites-enabled/${CONFIG.downDomain}`);
  await ssh.execCommand('sudo nginx -t && sudo systemctl reload nginx');

  console.log('[7/7] Obtaining SSL certificates with Certbot & starting PM2...');
  await ssh.execCommand(`sudo certbot --nginx -d ${CONFIG.domain} -d www.${CONFIG.domain} --non-interactive --agree-tos -m ${CONFIG.sslEmail} --redirect || true`);
  await ssh.execCommand(`sudo certbot --nginx -d ${CONFIG.downDomain} --non-interactive --agree-tos -m ${CONFIG.sslEmail} --redirect || true`);
  await ssh.execCommand(`cd ${CONFIG.remoteDir} && pm2 start ecosystem.config.cjs && pm2 save`);
  ssh.dispose();
}

main().catch((err) => {
  console.error('Deployment Error:', err);
  process.exit(1);
});

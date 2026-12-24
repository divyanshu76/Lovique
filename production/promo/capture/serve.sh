# The production build, with the stand-in bucket behind it. Values here are not secrets.
cd "$(dirname "$0")/../../.."
nohup node production/promo/capture/storage.mjs > /dev/null 2>&1 &
R2_ACCOUNT_ID=local R2_ACCESS_KEY_ID=local R2_SECRET_ACCESS_KEY=local R2_BUCKET=promo R2_ENDPOINT=http://localhost:9000 \
GIFT_COOKIE_SECRET=local-recording-only nohup npx next start -p 3300 > /dev/null 2>&1 &
for i in $(seq 40); do curl -s -o /dev/null localhost:3300 && break; sleep .5; done

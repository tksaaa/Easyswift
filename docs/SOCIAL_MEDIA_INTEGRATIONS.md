# Instagram and TikTok

**State: IMPLEMENTED, MOCK_VERIFIED, EXTERNALLY_BLOCKED. No account is connected and nothing has been posted.** The links on the website are only links.

| Account | Can publish | Permission |
|---|---|---|
| Instagram @easyswift.ae | Pictures, reels | `instagram_business_basic`, `instagram_business_content_publish` |
| Instagram @easy.swiftae | Same, connected separately | Same |
| TikTok @easyswift.ae | Video | `user.info.basic`, `user.info.profile`, `video.publish` |

Official APIs only: Instagram API with Instagram Login, and TikTok's Content Posting API. No password, cookie or scraping.

## Connecting Instagram

1. Both accounts must be **professional** (business or creator).
2. Create an app at developers.facebook.com, add Instagram, and choose the API with Instagram login.
3. Add the return address shown in EasySwift: `https://app.easyswift.online/app/ai/oauth`.
4. AI Agent › Connected accounts › the account › App details: enter the app id and secret.
5. Press Sign in and approve on Instagram's own page. If a different account signs in, it is refused.
6. Accounts with a role in the app work at once. For others, Meta's app review is needed.

## Connecting TikTok

1. Create an app at developers.tiktok.com with Login Kit and the Content Posting API. Add the same return address.
2. Enter its details and sign in, as above.
3. **Until TikTok audits the app, posts are visible only to the account itself.** The screen offers only what TikTok allows.

## What is checked before publishing

| | Instagram picture | Instagram reel | TikTok video |
|---|---|---|---|
| File | JPEG, 8 MB | MP4 or MOV, 300 MB | MP4, MOV or WebM, 64 MB |
| Shape | 4:5 to 1.91:1 | Vertical | Vertical |
| Length | — | 3 s to 15 min | 3 s to 10 min |
| Caption | 2,200 letters, 30 hashtags | Same | 2,200 letters |

These are our limits. They stay inside those of the networks as read on 24 December 2026.

For TikTok a person must choose who sees the post, and whether comments, duets and stitches are allowed. Nothing is chosen in advance.

## Publishing once

Instagram fetches the file from `https://easyswift.online/api/public/media/…`, a signed link that lasts one hour and opens that file only. The last step is sent once. If its answer is lost, the post is marked "unknown" and nobody retries it before looking at the account.

## Keeping it working

Instagram tokens last about 60 days and TikTok's one day; both are renewed when used. After a long pause, sign in again. The connection card shows the expiry date.

Sources: [Instagram publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing), [TikTok login](https://developers.tiktok.com/doc/login-kit-web), [TikTok posting](https://developers.tiktok.com/doc/content-posting-api-get-started).

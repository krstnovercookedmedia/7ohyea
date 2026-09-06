/**
 * Download the 19 customer photos attached to the Wix reviews.
 *
 *   1. 🔴 FIRST, allow this site to save more than one file. In Chrome: click
 *      the icon left of the address bar → Site settings → **Automatic downloads
 *      → Allow**. Without this the browser saves the first file and silently
 *      refuses the rest, which is what happened last time.
 *   2. Open any manage.wix.com page. Console (F12). Paste this, Enter.
 *   3. It saves 19 .jpg files, one every 700ms, and prints a tally.
 *   4. Send me all 19.
 *
 * ── Why the filenames look like that ─────────────────────────────────────────
 *
 * 🔴 **No hyphens, deliberately.** The last review-photo batch was uploaded as
 * `berry-cherry-15-riv-1.webp` and arrived in Storage as `berrycherry15riv1.webp`
 * — something between the chat client and the bucket stripped them — so every
 * URL 404'd while the bucket looked correct and public. Names without hyphens
 * cannot lose any, and they still satisfy isOwnReviewImage()'s
 * `^[a-z0-9][a-z0-9-]*\.webp$`.
 *
 * 🔴 **The numbers are not sequential, and must not be renumbered.** They are
 * the names the original capture assigned, and `wix-reviews.json` records which
 * review owns which file. Renaming them to 1..19 breaks that mapping, and a
 * photo attached to the wrong review is a stranger's picture published under
 * someone else's words.
 *
 * ── Why this is separate from the reviews import ─────────────────────────────
 *
 * The reviews themselves are already imported by
 * supabase/migrations/2026_09_reviews_wix_all.sql, which deliberately writes no
 * image URLs. An object has to exist in the review-images bucket before a row
 * points at it: a URL written first renders a broken image on the page whose
 * entire job is to look trustworthy. ReviewImages hides a tile whose URL fails,
 * so it would not be loud — it would just quietly show fewer photos than there
 * are.
 *
 * These are strangers' phone photographs. The upload route re-encodes through
 * sharp, which strips EXIF and therefore the GPS coordinates of the house they
 * were taken in. Do not put these into the bucket by any other route.
 */
(async () => {
  const PHOTOS = [
    ["wixriv1.jpg", "https://static.wixstatic.com/media/b06e9d_75cf694c2b4c462a98738d3c19844b55~mv2.jpg"],   // AJ
    ["wixriv3.jpg", "https://static.wixstatic.com/media/711625_7148514042cb47e390f629a34636b34d~mv2.jpg"],   // Trav
    ["wixriv4.jpg", "https://static.wixstatic.com/media/711625_c4ace1ae128241d3bf9afd9a256ed293~mv2.jpg"],   // Trav
    ["wixriv7.jpg", "https://static.wixstatic.com/media/42497c_9b93798761bb469caff2f7328009db82~mv2.jpg"],   // Tdawg
    ["wixriv9.jpg", "https://static.wixstatic.com/media/8aad6b_7924cc705cd54481b3fed918d11522e3~mv2.jpg"],   // Jordan
    ["wixriv11.jpg", "https://static.wixstatic.com/media/57eb36_157bc2140fd14a4689ebd1d867e16077~mv2.jpg"],   // Noah
    ["wixriv13.jpg", "https://static.wixstatic.com/media/cbc994_054644e5d5d8424ebd8e7d7522bd8f70~mv2.jpg"],   // Vena
    ["wixriv15.jpg", "https://static.wixstatic.com/media/89b5c5_4a37e29f4be9412faec9a34461ac6041~mv2.jpg"],   // Thad
    ["wixriv17.jpg", "https://static.wixstatic.com/media/eb5841_591f6f23e2b846bbad86ea5826b1ac7f~mv2.png"],   // Absternak
    ["wixriv18.jpg", "https://static.wixstatic.com/media/eb5841_ffa421bbd83543a1a1f1548a6d26abef~mv2.png"],   // Absternak
    ["wixriv21.jpg", "https://static.wixstatic.com/media/1b69e2_2ed0d2474b474c3890d5f8b8c51f346d~mv2.jpg"],   // YxngHackey
    ["wixriv22.jpg", "https://static.wixstatic.com/media/1b69e2_c334d3272b54432d8c1565707b203dcd~mv2.jpg"],   // YxngHackey
    ["wixriv25.jpg", "https://static.wixstatic.com/media/8600a3_ae19a36b4a5d49d0bcadb6830cae3bd5~mv2.jpg"],   // Matt Murphy
    ["wixriv27.jpg", "https://static.wixstatic.com/media/609921_6d8c236bd3b3449a8a5b3b59e571203c~mv2.jpg"],   // Funky Frugal Mom
    ["wixriv29.jpg", "https://static.wixstatic.com/media/609921_a293d01d57c24b38adbd408be03aef8e~mv2.jpg"],   // Funkyfrugalmom
    ["wixriv31.jpg", "https://static.wixstatic.com/media/609921_f946ac8dbfeb467f8f60bff6c3072c2b~mv2.jpg"],   // FunkyFrugalMom
    ["wixriv33.jpg", "https://static.wixstatic.com/media/71d0a9_aa553a3d6c78480381bd377a1bc3922b~mv2.jpg"],   // Riv
    ["wixriv35.jpg", "https://static.wixstatic.com/media/9aa8ae_36a8e76515784dc8bcb3e0701f4fa1a1~mv2.jpg"],   // TeaTime
    ["wixriv37.jpg", "https://static.wixstatic.com/media/c28b77_fbd7f4321cbb4a6e99b5bd6b6d1e6b52~mv2.jpg"],   // Brent
  ];

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let ok = 0;
  const failed = [];

  for (const [file, url] of PHOTOS) {
    // Wix serves a transformed thumbnail by default; without the transform
    // segment this is the original the customer uploaded.
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await res.blob());
      a.download = file;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      ok++;
      console.log(`  ${ok}/${PHOTOS.length}  ${file}`);
      await sleep(700);
    } catch (err) {
      failed.push(file);
      console.warn('  could not fetch ' + file, err.message);
    }
  }

  // ⚠️ This counts fetches, NOT files on disk. A browser that refuses the save
  // gives the page no error at all, which is exactly how the first run reported
  // 32 photos while none of them landed. Check the folder, not this number.
  console.log(`\n${ok} of ${PHOTOS.length} fetched.`);
  if (failed.length) console.warn('failed to fetch:', failed);
  console.log('🔴 Now COUNT THE FILES in your Downloads folder. This tally says');
  console.log('   the images were fetched, not that the browser saved them — a');
  console.log('   refused save is silent. If it is short of 19, allow automatic');
  console.log('   downloads for this site and run the script again.');
})();

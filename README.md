# Pressed

Your wardrobe on your phone: photograph your clothes, get them cut out and ironed, and get help deciding what to wear.

## What it does

* **Closet.** Take photos one at a time or pick many at once. Each piece hangs on a rail by category, with its title, brand and colour. Add a front and a back photo to any piece.
* **Many at once.** Pick your whole wardrobe. Photos iron in the background, get a suggested category, and wait for you to check them together.
* **Suits.** Photograph the jacket and the pants, and Pressed keeps them as a set. You choose whether they are also worn separately.
* **Ironing.** Removes the background, turns the photo upright, straightens the garment, and evens out the light and shadow that creases cause. Prints and stripes are kept.
* **Today.** Suggests outfits by colour, warmth, occasion and what you wore recently. Like or Not for me teaches it your taste. Tap a piece to swap it, add shoes, a hat or a coat, or save the outfit for later.
* **Outfits.** Reuse saved outfits: wear one today or plan it for a day.
* **Occasions.** Everyday, Work, Going out, Gym and Formal, plus your own.
* **Pairing rules.** On any piece, choose what it should never or always be worn with.
* **Week.** Plan seven days, or fill the empty ones in one tap, matched to each day's forecast.
* **Trips.** Enter a place and dates to get outfits and a packing list.
* **Laundry.** Flag pieces that need washing. The day after you wear something, Pressed asks what goes in the laundry.

## Privacy and backups

Photos are processed and stored in your browser on your device. There is no account and no server. Two things use the network, and only if you choose them:

1. "Use my weather" sends your location, rounded to about 10 km, to open-meteo.com. Trips send the place name you type.
2. The tool for busy backgrounds is downloaded from this site once. It then works offline.

Clearing browser data erases the closet. Save backup puts one zip in your Downloads folder with every photo and all your plans. Restore it from Closet, under Backup and settings.

## Taking good photos

Lay the garment flat on a plain surface in a different colour from the fabric. Shoot from straight above in even light, with some space around the edges. Clothes on a hanger work too: the hanger is taken out for you.

## Limits of the ironing

It evens out lighting. It cannot show fabric hidden inside a fold, and at full strength it also softens seams and collars. Use the Iron slider to choose how much.

## Run it

It is plain HTML, CSS and JavaScript with no build step.

    python3 -m http.server 8000

To put it online, turn on GitHub Pages for the `main` branch. After that, `./deploy.sh` publishes changes.

The busy-background tool is U2-Netp (Apache 2.0) running on ONNX Runtime Web (MIT). The upright and category detectors were trained on Fashion-MNIST (MIT, Zalando SE). HEIC photos are read with libheif (LGPL 3.0, unmodified, from the libheif-js package). Licences are in `vendor/`.

Font: Familjen Grotesk, SIL Open Font License (`fonts/OFL.txt`).

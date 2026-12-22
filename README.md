# Pressed

Your wardrobe on your phone: photograph your clothes, get them cut out and ironed, and get help deciding what to wear.

## What it does

* **Closet.** Take photos one at a time or pick many at once. Each piece hangs on a rail by category, with its colour detected for you.
* **Ironing.** Removes the background, straightens the garment, and evens out the light and shadow that creases cause. Prints and stripes are kept.
* **Today.** Suggests outfits by colour, warmth, dress level and what you wore recently. Tap a piece to swap it.
* **Week.** Plan seven days, or fill the empty ones in one tap.
* **Laundry.** Flag pieces that are in the laundry. They are left out of suggestions, and planned outfits warn you about them.

## Privacy

Photos are processed and stored in your browser on your device. There is no account and no server. The one network call is optional: "Use my weather" sends your location, rounded to about 10 km, to open-meteo.com.

Clearing browser data erases the closet. Use Closet, then Backup and share, to save a copy.

## Taking good photos

Lay the garment flat on a plain surface in a different colour from the fabric. Shoot from straight above in even light, with some space around the edges.

## Limits of the ironing

It evens out lighting. It cannot show fabric hidden inside a fold, and at full strength it also softens seams and collars. Use the Iron slider to choose how much.

## Run it

It is plain HTML, CSS and JavaScript with no build step.

    python3 -m http.server 8000

To put it online, turn on GitHub Pages for the `main` branch. After that, `./deploy.sh` publishes changes.

Font: Familjen Grotesk, SIL Open Font License (`fonts/OFL.txt`).

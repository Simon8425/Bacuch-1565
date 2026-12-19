# Checking foliage in [issue #5](https://github.com/Simon8425/Bacuch-1565/issues/5)

The [reported view](leaves-and-grass.jpg) has ripe wheat in front of the shrubs. Use the meadow to judge grass colour and the hedge to judge leaf shading. The wheat should stay gold.

## Reproduce

Load `dev.html?pause=1&hud=0` at 1280 × 800, device scale 1, Ultra. Once the game has loaded, run these in the console, one view at a time. The hedge is a reconstruction of the reported angle. Its exact camera and time were not supplied.

```js
SK.STILL = 1;
await __sk.view([-236,null,-299], [-249,null,-297], 22, 'day');
// Move in to see the layers of leaves.
await __sk.view([-243,null,-302], [-249,null,-297], 25, 'day');
// Compare the same sprays with sunlight coming from the other side.
await __sk.view([-235,null,-307], [-249,null,-296], 33, 'day');
await __sk.view([-235,null,-307], [-249,null,-296], 33, 'morning');
```

The first camera is also `hedgerow` in [the fixed views](../../tools/look/views.json). Check `edge`, `deep`, `meadow`, `aerial` and `lowsun` for effects elsewhere. On the close camera, use `__sk.show('shadow')` followed by `__sk.advance(8)`. Repeat with `direct`, `ambient`, `glow` and finally `''` to restore the usual picture. Check that the dark gaps in the branches also interrupt transmitted light. The ambient pass should still show leaves there.

## Photographs and measurements

The default afternoon is 15.23 decimal hours, about 15:14. [Chmee2's woodland photograph](https://commons.wikimedia.org/wiki/File:Boubinsky_prales_during_NS_Boubinsky_prales_in_summer_2011_%282%29.JPG) was taken on 2 July at 15:14. The local [reference measurements](../../tools/realism/real.json) include four pictures from that summer series (2, 5, 19, 3). Their lighter greens have CIELAB hue angles of 127–135° and chroma of 22–33. The [June meadow](https://commons.wikimedia.org/wiki/File:Br%C3%BCggen,_Brachter_Wald,_2020-06_CN-01.jpg) and [second view](https://commons.wikimedia.org/wiki/File:Br%C3%BCggen,_Brachter_Wald,_2020-06_CN-14.jpg) have lighter greens at 114–115° and darker greens at 133–137°. These are guides. The canopy, weather and camera exposures differ.

Use [measure](../../tools/realism/metrics.js) on the finished sRGB frames. It excludes sky, selects coloured pixels in the yellow-to-green range and divides them into thirds by lightness. In this range increasing hue moves away from yellow toward green. The thirds describe brightness and do not classify individual pixels as sunlit or shadowed.

## Results

These are Chrome for Testing captures on Windows, starting from `33b98da`. Crop coordinates are in pixels from the upper left. Crop before measuring to keep the wheat out of the hazel sample.

| View | Lighter hue | Darker hue | Lighter chroma | Darker L* |
|---|---:|---:|---:|---:|
| Meadow, full frame | 111.0 → 113.7° | 125.9 → 132.3° | 33.1 → 32.3 | 18.1 → 16.1 |
| Hedgerow, 520 × 302 at (418, 170) | 113.6 → 127.7° | 124.2 → 135.0° | 39.3 → 33.8 | 19.8 → 15.2 |
| Forest edge, 400 × 300 at (680, 60) | 112.0 → 123.7° | 122.4 → 132.8° | 45.1 → 41.9 | 15.2 → 14.0 |

The biggest change is on the hazel. The brightest sprays at the forest edge still have more colour than the woodland photos. Deep forest is also darker than those references. Check the shape of the shadows in the separate passes before adjusting the palette further.

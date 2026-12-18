#!/usr/bin/env bash
# Generates Android launcher icons + splash screens from ../web/icon.svg and native/icon/*.svg.
# Needs: rsvg-convert (librsvg), magick (imagemagick).
set -euo pipefail
cd "$(dirname "$0")"
RES=android/app/src/main/res
ICON=../web/icon.svg
FG=native/icon/foreground.svg
BG=native/icon/background.svg
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

declare -A LEGACY=([mdpi]=48 [hdpi]=72 [xhdpi]=96 [xxhdpi]=144 [xxxhdpi]=192)
declare -A ADAPT=([mdpi]=108 [hdpi]=162 [xhdpi]=216 [xxhdpi]=324 [xxxhdpi]=432)

for d in "${!LEGACY[@]}"; do
  s=${LEGACY[$d]}; a=${ADAPT[$d]}; dir=$RES/mipmap-$d
  mkdir -p "$dir"
  rsvg-convert -w "$s" -h "$s" "$ICON" -o "$dir/ic_launcher.png"
  # round legacy icon: background circle + glyph
  rsvg-convert -w "$s" -h "$s" "$BG" -o "$TMP/bg.png"
  rsvg-convert -w "$s" -h "$s" "$FG" -o "$TMP/fg.png"
  magick "$TMP/bg.png" "$TMP/fg.png" -composite \
    \( -size "${s}x${s}" xc:none -fill white -draw "circle $((s/2)),$((s/2)) $((s/2)),0" \) \
    -compose DstIn -composite "$dir/ic_launcher_round.png"
  rsvg-convert -w "$a" -h "$a" "$FG" -o "$dir/ic_launcher_foreground.png"
  rsvg-convert -w "$a" -h "$a" "$BG" -o "$dir/ic_launcher_background.png"
done

mkdir -p "$RES/mipmap-anydpi-v26"
for n in ic_launcher ic_launcher_round; do
  cat > "$RES/mipmap-anydpi-v26/$n.xml" <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
XML
done

# Splash screens: gradient with the glyph centred, at each existing splash size
for f in $(find "$RES" -name splash.png); do
  read -r w h < <(magick identify -format '%w %h\n' "$f")
  m=$(( (w < h ? w : h) * 3 / 4 ))
  magick -size "${w}x${h}" gradient:'#7471fa-#4338ca' "$TMP/sbg.png"
  rsvg-convert -w "$m" -h "$m" "$FG" -o "$TMP/sfg.png"
  magick "$TMP/sbg.png" "$TMP/sfg.png" -gravity center -composite "$f"
done
echo "Icons written to $RES"

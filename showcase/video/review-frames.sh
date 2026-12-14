#!/usr/bin/env bash
# Extract review frames from the render and report audio levels. Run inside rr.sh.
set -e
MP4=out/scout-research-showcase.mp4
FF="node node_modules/@remotion/cli/remotion-cli.js ffmpeg"
mkdir -p out/review
for f in 30 140 230 300 360 420 470 540 620 680 720 800 900 990 1060 1120 1180 1240 1290 1330 1400 1480 1540 1620 1700 1780 1850 1915; do
  $FF -hide_banner -loglevel error -y -ss $(awk "BEGIN{printf \"%.4f\", ($f+0.5)/30}") -i $MP4 -frames:v 1 out/review/f$(printf %04d $f).png
done
ls out/review | wc -l
$FF -hide_banner -nostats -i $MP4 -af volumedetect -vn -f null /dev/null 2>&1 | grep -E "max_volume|mean_volume" || true

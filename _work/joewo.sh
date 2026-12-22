#!/bin/bash
# usage: joewo.sh START DUR "hook1" "hook2" out.mp4
set -e
G="$HOME/Desktop/hypecuts"; SRC="$G/исходники/joewo/vod_2922663725.mp4"; F="$G/_work/fonts"; O="$G/клипы/joewo"; mkdir -p "$O"
T=$(mktemp -d); printf '%s' "$3" > $T/h1; printf '%s' "$4" > $T/h2
FO=$(python3 -c "print($2-0.4)")
ffmpeg -v error -y -ss "$1" -t "$2" -i "$SRC" -filter_complex "
[0:v]fps=30,split=3[a][b][c];
[a]scale=-2:1920,crop=1080:1920,gblur=sigma=30,eq=brightness=-0.25[bg];
[b]crop=322:154:958:236,scale=1080:516:flags=lanczos[cam];
[c]crop=944:708:0:6,scale=1080:810:flags=lanczos[gp];
[bg][cam]overlay=0:300[v1];[v1][gp]overlay=0:830,setsar=1,
drawbox=x=0:y=816:w=1080:h=14:color=0xc8ff2e:t=fill,
drawtext=fontfile=$F/InterDisplay-Black.otf:textfile=$T/h1:fontsize=68:fontcolor=white:borderw=6:bordercolor=black:x=(w-tw)/2:y=110,
drawtext=fontfile=$F/InterDisplay-Black.otf:textfile=$T/h2:fontsize=68:fontcolor=0xc8ff2e:borderw=6:bordercolor=black:x=(w-tw)/2:y=195,
drawtext=fontfile=$F/InterDisplay-Black.otf:text='JoeWo  |  twitch.tv/joewo':fontsize=44:fontcolor=white:box=1:boxcolor=0x9146FF:boxborderw=16:x=(w-tw)/2:y=1680,
drawtext=fontfile=$F/InterDisplay-Bold.otf:text='@hypecutsgg':fontsize=34:fontcolor=white@0.8:x=(w-tw)/2:y=1790,
fade=t=out:st=$FO:d=0.4[v]" -map "[v]" -map 0:a -af "afade=t=out:st=$FO:d=0.4" -c:v libx264 -preset veryfast -crf 19 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart "$O/$5"
rm -rf $T; echo "ok $5"

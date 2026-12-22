#!/bin/bash
# usage: split.sh TOP.mp4 BOT.mp4 "hook1" "hook2" OUT.mp4
set -e
F="$(dirname "$0")/../fonts"
TOP="$1"; BOT="$2"; H1="$3"; H2="$4"; OUT="$5"
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$TOP")
D2=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$BOT")
DUR=$(python3 -c "print(min($DUR,$D2))")
CS=$(python3 -c "print(round($DUR-2.6,2))")
B="$F/InterDisplay-Black.otf"; R="$F/InterDisplay-Bold.otf"
ffmpeg -v error -y -i "$TOP" -i "$BOT" -filter_complex "
[0:v]scale=-2:960,crop=1080:960,fps=30,setsar=1[t];
[1:v]scale=-2:960,crop=1080:960,fps=30,setsar=1[b];
[t][b]vstack=inputs=2,trim=0:$DUR,setpts=PTS-STARTPTS,
drawbox=x=0:y=954:w=1080:h=12:color=white@1:t=fill,
drawtext=fontfile=$B:text='GOOD':fontsize=64:fontcolor=0x0b3d2e:box=1:boxcolor=0x7CF5C8:boxborderw=16:x=40:y=850,
drawtext=fontfile=$B:text='EVIL':fontsize=64:fontcolor=white:box=1:boxcolor=0xD7263D:boxborderw=16:x=40:y=1000,
drawtext=fontfile=$B:text='HOW TO GOD':fontsize=46:fontcolor=black:box=1:boxcolor=white:boxborderw=14:x=w-tw-40:y=938,
drawtext=fontfile=$B:text='$H1':fontsize=74:fontcolor=white:borderw=7:bordercolor=black:x=(w-tw)/2:y=120:enable='lt(t,$CS)',
drawtext=fontfile=$B:text='$H2':fontsize=74:fontcolor=0xFFE14D:borderw=7:bordercolor=black:x=(w-tw)/2:y=210:enable='lt(t,$CS)',
drawtext=fontfile=$B:text='Search HOW TO GOD':fontsize=78:fontcolor=white:box=1:boxcolor=black@0.82:boxborderw=26:x=(w-tw)/2:y=1420:enable='gte(t,$CS)',
drawtext=fontfile=$R:text='on the Meta Quest store':fontsize=58:fontcolor=0x7CF5C8:box=1:boxcolor=black@0.82:boxborderw=22:x=(w-tw)/2:y=1545:enable='gte(t,$CS)',
drawtext=fontfile=$R:text='@hypecutsgg':fontsize=36:fontcolor=white@0.85:borderw=3:bordercolor=black:x=(w-tw)/2:y=1830[v];
[0:a]volume=0.9[a0];[1:a]volume=0.9[a1];[a0][a1]amix=inputs=2:duration=shortest,atrim=0:$DUR,asetpts=PTS-STARTPTS[a]" \
-map "[v]" -map "[a]" -c:v libx264 -preset veryfast -crf 19 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart "$OUT"
echo "done $OUT $DUR"

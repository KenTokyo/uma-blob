#!/bin/sh
# WAVs from tools/sfx.mts → public/audio/*.mp3, and the music take as a seamless loop.
#   sh tools/audio.sh <wav-folder> <music.flac>
set -e
out="$(dirname "$0")/../public/audio"
mkdir -p "$out"
for f in "$1"/*.wav; do
  n=$(basename "$f" .wav)
  ffmpeg -y -loglevel error -i "$f" -codec:a libmp3lame -b:a 112k "$out/$n.mp3"
done
# the last four seconds fold into the first four, so the end runs into the beginning
ffmpeg -y -loglevel error -i "$2" -filter_complex \
  "[0:a]asplit=3[a][b][c];[a]atrim=4:60,asetpts=PTS-STARTPTS[body];[b]atrim=60:64,asetpts=PTS-STARTPTS[tail];[c]atrim=0:4,asetpts=PTS-STARTPTS[head];[tail][head]acrossfade=d=4:c1=qsin:c2=qsin[x];[body][x]concat=n=2:v=0:a=1[loop]" \
  -map "[loop]" -codec:a libmp3lame -b:a 128k "$out/music.mp3"
du -sh "$out"

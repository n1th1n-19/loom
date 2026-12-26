#!/usr/bin/env bash
# Download the source recordings: instruments, body sounds and a hum (CC0), voices (CC BY 4.0).
# Usage: tools/fetch-samples.sh <folder>    Needs curl and jq.
set -euo pipefail
out=${1:?Give a folder to download into}
mkdir -p "$out"

tree() { curl -sS --fail "https://api.github.com/repos/$1/git/trees/HEAD?recursive=1"; }
[ -s "$out/vcsl.json" ] || tree sgossner/VCSL > "$out/vcsl.json"
[ -s "$out/vsco.json" ] || tree sgossner/VSCO-2-CE > "$out/vsco.json"

# Each line: our folder, the library, and which of its files to take.
want() {
  local folder=$1 repo=$2 list=$3 match=$4
  mkdir -p "$out/$folder"
  jq -r --arg m "$match" --arg out "$out/$folder" --arg base "https://raw.githubusercontent.com/sgossner/$repo/master/" '
    .tree[] | select(.type == "blob" and (.path | test($m)))
    | "url = \"\($base)\(.path | split("/") | map(@uri) | join("/"))\"\noutput = \"\($out)/\(.path | split("/") | last)\""
  ' "$out/$list.json"
}
{
  want harp        VCSL      vcsl 'Folk Harp/.*_v2_RR1\.wav$'
  want kalimba     VCSL      vcsl 'Kalimba, Kenya/.*\.wav$'
  want box         VCSL      vcsl 'Struck Idiophones/Glockenspiel/glock_medium_.*\.wav$'
  want drums       VCSL      vcsl '(BDrumNew_hit_v5|HDrum[LS]_Hit_v3|(Tumba|Conga|Quinto)_HitN_v3|Darbuka_[1-5]_hit_vl2)_rr[12].*\.wav$'
  want cello       VSCO-2-CE vsco 'Cello Section/susvib/.*_v1_1\.wav$'
  want cello-short VSCO-2-CE vsco 'Cello Section/pizzT/.*_v2_RR1\.wav$'
  want flute       VSCO-2-CE vsco 'Flute/susvib/.*_v1_1\.wav$'
  want flute-short VSCO-2-CE vsco 'Flute/stac/.*_v2_rr1\.wav$'
  mkdir -p "$out/voices"
  voice() { printf 'url = "%s/%s"\noutput = "%s/voices/%s"\n' "$1" "$2" "$out" "$2"; }
  for singer in f{1..9} m{1..11}; do for vowel in a o; do
    voice https://raw.githubusercontent.com/mblackman/vocalset-vowel-voicebanks/HEAD/source/vocalset "${singer}_long_straight_$vowel.wav"
  done; done
  for sound in {stomp_l,chestthump_l,handclap}_vl2_rr{1,2} snap_{l,r}_rr1 cheek_l{in,out}_rr1; do
    voice https://raw.githubusercontent.com/sfzinstruments/body_percussion/HEAD/Samples/body "$sound.wav"
  done
  voice https://upload.wikimedia.org/wikipedia/commons/5/5b Woman_humming_a_nondescript_tune.wav
} > "$out/curl.cfg"
curl -sS --fail --parallel --parallel-max 12 --config "$out/curl.cfg"
for folder in "$out"/*/; do printf '%s %s\n' "$(find "$folder" -name '*.wav' | wc -l)" "$folder"; done

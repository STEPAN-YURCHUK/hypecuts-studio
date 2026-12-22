cd "$(dirname "$0")"; S=../исходники/joewo/fresh; O=../клипы/joewo_fresh
r(){ g=$1; shift; GAME=$g timeout 170 ../.venv/bin/python clip_v3.py "$@" 2>&1 | grep -E "^ok|rror" ; }
case $1 in
1) r WARZONE $S/w_19270.ts 12 42 "2ND PLACE LIKE THIS..." "chat: what did I just watch" "" $O/01_second_place.mp4
   r WARZONE $S/f_spanish.mp4 0 58 "“TRUST ME, I WON’T SHOOT”" "look what he did to them" "" $O/02_trust_me.mp4 ;;
2) r WARZONE $S/w_8490.ts 22 44 "HE STAYED ON THE ROOF" "and won the whole game" "" $O/03_roof_win.mp4
   r WARZONE $S/f_gfhsd.mp4 0 34.2 "MATCHMAKING SENT A DEMON" "first in the world with this camo" "" $O/04_sbmm_demon.mp4 ;;
3) r WARZONE $S/w_2550.ts 0 30 "HE PLANNED IT IN THE GAS" "first game, first win" "" $O/05_gas_plan.mp4
   r WARZONE $S/f_hesback.mp4 0 25.5 "THE MOVEMENT KING IS BACK" "bhops are back in Warzone" "" $O/06_hes_back.mp4 ;;
4) r WARZONE $S/w_24850.ts 22 45 "CHAT: BRO IS MOVING" "watch the final fight" "" $O/07_bro_moving.mp4
   r WARZONE $S/w_6970.ts 28 34 "FINAL CIRCLE, ONE GOAL" "the greatest teammate of all time" "" $O/08_goat_teammate.mp4 ;;
5) r WARZONE $S/w_6650.ts 22 46 "“CAN I RELOAD PLEASE?”" "W’s for big Josh" "" $O/09_reload_please.mp4 ;;
esac

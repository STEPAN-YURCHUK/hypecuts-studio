cd "$(dirname "$0")"; S=../исходники/joewo/clips; O=../клипы/joewo
r(){ g=$1; shift; GAME=$g timeout 170 python3 clip_v3.py "$@" 2>&1 | grep -E "^ok|rror" ; }
case $1 in
1) r WARZONE ../исходники/joewo/hq2/seg_6160.mp4 2 21 "4 KILLS IN 15 SECONDS" "chat thought he was cheating" "4.2,7.2,11.8,15.2" $O/08_joewo_four_kill.mp4
   r DMZ $S/c01.mp4 0 12.5 "TWO PUMPS. ONE SHOT." "the shotgun is broken" "" $O/09_joewo_two_pump.mp4 ;;
2) r WARZONE $S/c09.mp4 0 15.3 "TRIPLE DOWN IN SECONDS" "they couldn’t keep up" "" $O/10_joewo_triple_down.mp4
   r WARZONE $S/c04.mp4 0 39 "CHAT SAID HE’S HACKING" "watch the jumpshot" "" $O/11_joewo_hes_hacking.mp4 ;;
3) r WARZONE $S/c05.mp4 0 30 "FINAL KILL FOR THE WIN" "Warzone victory" "" $O/12_joewo_final_kill.mp4
   r WARZONE $S/c11.mp4 0 31 "THE MOVEMENT IS UNREAL" "chat says he’s getting banned" "" $O/14_joewo_movement.mp4 ;;
4) r WARZONE $S/c10.mp4 0 24.5 "NOT LIKE THIS..." "the father of resurgence" "" $O/15_joewo_resurgence.mp4
   r WARZONE $S/c12.mp4 14 32 "THEY DIDN’T LAST 20 SECONDS" "last respawn of the night" "" $O/16_joewo_20_seconds.mp4 ;;
5) r DMZ $S/c07.mp4 0 40 "THE WORST SITUATION POSSIBLE" "and he still extracted" "" $O/17_joewo_extract.mp4 ;;
6) r DMZ $S/c16.mp4 0 33 "GREATEST SNIPER OF ALL TIME?" "he called it first" "" $O/18_joewo_sniper.mp4 ;;
7) r DMZ $S/c14.mp4 0 30 "I’M SO DEAD..." "there’s a player right above him" "" $O/13_joewo_so_dead.mp4 ;;
esac

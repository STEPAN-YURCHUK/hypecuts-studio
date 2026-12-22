cd "$(dirname "$0")"; S=../исходники/joewo/clips; O=../клипы/joewo
r(){ timeout 80 python3 clip_v2.py "$@" 2>&1 | grep -E "^ok|Error" ; }
case $1 in
a)
r ../исходники/joewo/hq2/seg_6160.mp4 2 21 "4 KILLS IN 15 SECONDS" "chat thought he was cheating" "4.2,7.2,11.8,15.2" $O/08_joewo_four_kill.mp4
r $S/c01.mp4 0 12.5 "TWO PUMPS. ONE SHOT." "the shotgun is broken" "" $O/09_joewo_two_pump.mp4
r $S/c09.mp4 0 15.3 "TRIPLE DOWN IN SECONDS" "they couldn’t keep up" "" $O/10_joewo_triple_down.mp4
r $S/c04.mp4 0 39 "CHAT SAID HE’S HACKING" "watch the jumpshot" "" $O/11_joewo_hes_hacking.mp4 ;;
b)
r $S/c05.mp4 0 30 "FINAL KILL FOR THE WIN" "Warzone victory" "" $O/12_joewo_final_kill.mp4
r $S/c11.mp4 0 31 "THE MOVEMENT IS UNREAL" "chat says he’s getting banned" "" $O/14_joewo_movement.mp4
r $S/c10.mp4 0 24.5 "NOT LIKE THIS..." "the father of resurgence" "" $O/15_joewo_resurgence.mp4 ;;
c)
r $S/c12.mp4 14 32 "THEY DIDN’T LAST 20 SECONDS" "last respawn of the night" "" $O/16_joewo_20_seconds.mp4
r $S/c07.mp4 0 40 "THE WORST SITUATION POSSIBLE" "and he still extracted" "" $O/17_joewo_extract.mp4
r $S/c16.mp4 0 33 "GREATEST SNIPER OF ALL TIME?" "he called it first" "" $O/18_joewo_sniper.mp4 ;;
esac

# KAIST Campus Gear Advisor — 설계 및 테스트 계획 (최종)

> 거리와 고도는 모두 **placeholder**입니다. 실측 후 숫자가 바뀝니다.
> 표와 테스트의 파워·속도·시간 값은 아래 공식으로 손계산해 검증했습니다.

---

## 1. Problem Definition

### 1.1 Problem statement (slide-ready)
- KAIST campus has steep hills: **Sports Complex hill, Auditorium hill, Auditorium→N1 hill, hill before KAIMARU.**
- Riders on ordinary 21-speed city bikes shift too late or pick the wrong gear → legs overload, or they get off and walk.
- A city bike's lightest gear (28/28 = **1.00**) is ~1.6× heavier than a modern MTB's (32/51 ≈ **0.63**), so gear choice matters even more.
- **Goal:** given a rider, a bike, and a start/end point, tell the rider which gear to use on each segment and where to shift — **ride first, walk last.**

### 1.2 Inputs
| Input | Content | Default | Source |
|---|---|---|---|
| Rider | weight, fitness level 1–4 | 73 kg, level 2 (average) | user (Enter = default) |
| Bike | chainrings, cogs, wheel, mass | 28/38/48 × 14-16-18-20-22-24-28, 700x35c (2.168 m), 14 kg | `data/defaults.json` |
| Campus map | nodes (name, elevation), edges (distance) | hand-built | `data/campus.json` |
| Start / End | choose from numbered list | – | user |

※ 키(height)는 계산에 쓰이지 않으므로 입력에서 뺍니다 (간결화).

### 1.3 Outputs
1. Route summary (경유지, 거리, 상승고도, 예상 시간, 걷는 거리)
2. Color-coded segment table (기어, 속도, 케이던스, 파워/한계, load bar, reserve, 난이도)
3. Ride guide: 변속 지점과 걷지 않기 위한 팁
4. Result line + `route_plan.png` (선택)

### 1.4 Requirements
- **FR1** 기본 프로필을 보여 주고 덮어쓸 수 있다. 잘못된 입력은 죽지 않고 다시 묻는다.
- **FR2** 지점을 번호 목록으로 보여 준다. 시작 = 도착이면 다시 묻는다.
- **FR3** 노드 그래프에서 최단 경로를 찾는다 (Dijkstra).
- **FR4** 각 구간에 usable gear(12단) 하나를 추천하고 속도·케이던스·파워를 계산한다.
- **FR5** WALK가 아닌 모든 구간에서 `P ≤ P_peak`이고 reserve가 음수가 되지 않는다.
- **FR6** WALK는 1-1, 40 rpm으로도 `P_peak` 또는 남은 reserve를 넘을 때만 표시한다.
- **FR7** 40 m 미만 구간 때문에 변속을 지시하지 않는다.
- **FR8** HARD / PUSH 구간마다 걷지 않기 위한 팁을 1줄 이상 출력한다.
- **FR9** 요청 시 PNG를 저장한다. 색 미지원 환경에서는 색 없이 출력한다.
- **PR1** 계획 계산 < 1 s.  **PR2** 파워 계산 오차 ±0.5 W (손계산 대비).
- **PR3 (실주행 검증 목표)** 구간 시간 ±25%, 네 언덕 중 3개 이상에서 ride/walk 판정 일치.

---

## 2. Solution Strategy

### 2.1 Power model (steady state)
```
P = [ m·g·(sin θ + Crr·cos θ) + ½·ρ·CdA·v² ] · v / η
θ = atan(grade),  grade = Δelevation / distance,  m = rider + bike
v = (cadence / 60) · (chainring / cog) · wheel_circumference
```
| g | ρ | Crr | CdA | η |
|---|---|---|---|---|
| 9.81 | 1.2 kg/m³ | 0.008 (가정) | 0.55 m² (가정, 상체 세운 자세) | 0.95 (가정) |

### 2.2 Gear ladder (12 usable gears)
번호 규칙: front 1 = 28T(작은 체인링), rear 1 = 28T(큰 코그) → **1-1 = 가장 가벼움**. 체인 대각선 조합과 중복을 제외했습니다.

| Gear | 1-1 | 1-2 | 1-3 | 1-4 | 1-5 | 2-3 | 2-4 | 2-5 | 2-6 | 2-7 | 3-6 | 3-7 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Ratio | 1.00 | 1.17 | 1.27 | 1.40 | 1.56 | 1.73 | 1.90 | 2.11 | 2.38 | 2.71 | 3.00 | 3.43 |

1-1에서 70 rpm이면 9.1 km/h, 40 rpm이면 5.2 km/h입니다.

### 2.3 Effort model: sustainable limit + short-term reserve
```
P_limit = W/kg × weight          (level 1–4: 1.5 / 2.0 / 2.5 / 3.0 W/kg, 가정)
reserve = 140 J/kg × weight      (73 kg → 10.2 kJ, 가정: critical power / W′ 모델)
P_peak  = 2.0 × P_limit          (가정)
```
- 한계를 넘는 구간에서는 reserve를 `(P − P_limit) × time`만큼 씁니다.
- 한계 아래 구간에서는 `(P_limit − P) × time`만큼 회복합니다 (최대 100%).

### 2.4 Gear selection — `select_gear(segment, reserve)`
상수: `CAD_TARGET = 70`, `CAD_FLOOR = 40 rpm`, `V_CAP = 18 km/h`, `TARGET_FRACTION = 0.80`

1. **Comfort:** 70 rpm에서 `v ≤ V_CAP`이고 `P ≤ 0.8·P_limit`인 가장 무거운 기어를 고릅니다.
2. **Grind:** 없으면 1-1로 고정하고 케이던스를 70에서 40까지 내려 `P ≤ P_limit`이 되는 첫 값을 씁니다 (reserve 미사용).
3. **Push:** 40 rpm에서도 넘으면 1-1, 40 rpm으로 reserve를 써서 올라갑니다. 조건은 `P ≤ P_peak` **그리고** 필요 에너지 ≤ 남은 reserve입니다.
4. **Walk:** 3번 조건 중 하나라도 실패할 때만 WALK로 판정합니다 (4 km/h로 시간 계산).
5. **Downhill:** V_CAP에서 `P ≤ 0`이면 COAST로 판정합니다 (파워 0, 기어 2-4).

**Shift stability:** 40 m 미만 구간은 이웃 구간 중 더 가벼운 기어를 그대로 씁니다.

### 2.5 Difficulty levels
| Level | 조건 | Color |
|---|---|---|
| EASY | load < 0.60 (COAST 포함) | `#2E9E5B` green |
| MODERATE | 0.60 – 0.85 | `#E3B505` yellow |
| HARD | 0.85 – 1.00, 또는 cadence < 60 | `#F07F23` orange |
| PUSH | load > 1.00, reserve 사용, 탈 수 있음 | `#D7263D` red |
| WALK | `P > P_peak` 또는 reserve 부족 | `#6C757D` gray (빗금) |

`load = P / P_limit`

**Slide line:** *"Walk only if even gear 1-1 at 40 rpm needs more than the rider's short-term maximum, or more energy than the remaining reserve."*

기본 라이더(146 W, reserve 10.2 kJ) 예시:
| Hill | Result |
|---|---|
| 11%, 140 m | PUSH, 153 W, reserve 7% 사용 |
| 12%, 200 m | PUSH, 166 W, 27% 사용 |
| 15%, 300 m | WALK (12.0 kJ 필요 > 10.2 kJ) |
| 25%, 30 m | WALK (326 W > P_peak 292 W) |

### 2.6 Anti-walk tips (`ride_tips`, rule-based)
| 조건 | 문장 |
|---|---|
| HARD / PUSH 직전 | "Shift to 1-1 BEFORE the slope starts." |
| PUSH | "Build speed on the flat approach." / "Stand up for the last 30 m." |
| cadence < 55 | "Stand on the pedals if your legs stall." |
| 구간 후 reserve < 50% | "Spin easy after the top to recover." |

※ 모델은 가속을 계산하지 않습니다. "Build speed" 팁은 조언일 뿐입니다.

### 2.7 근거 자료 (조사 결과)
- 오르막 평균 케이던스 약 76 rpm, 내리막 약 55 rpm (XC 산악자전거, Macdermid & Stannard): https://salford-repository.worktribe.com/OutputFile/1493688
- 엘리트 XC 대회 평균 케이던스 77–81 rpm (Arriel et al., 2023): https://periodicos.uem.br/ojs/index.php/RevEducFis/article/view/67938
- XC 경기 현장과 실험실 케이던스 비교: https://pmc.ncbi.nlm.nih.gov/articles/PMC7101247
- 출력별 최적 케이던스: 100 W에서 57 rpm, 200 W에서 70 rpm (MacIntosh, 2차 요약 출처): https://sportsperformancebulletin.com/endurance-training/techniques/spin-cyclists-know-pedalling-cadence → 일반인 목표 60–70 rpm의 근거
- 물리 모델과 신경망의 파워 예측 성능에 유의차 없음 (Mayerhofer et al., 2023): https://www.sfu.ca/locomotionlab/assets/Mayerhofer-BioRxiv-2023.pdf → ML 대신 물리 모델을 택한 근거
- **아직 인용 필요:** Size Korea 성인 남성 평균 체중, W/kg 표, W′(reserve)·P_peak, Crr·CdA 값

---

## 3. Output Design

### 3.1 원칙
- 순서: 요약, 표, ride guide, 결과. 타기 전에 기억할 것은 ride guide 4–5줄입니다.
- **색은 난이도만 표현합니다.** 터미널과 그림이 같은 5색을 씁니다.
- ANSI escape code를 직접 씁니다 (`rich` 미사용, 설치 불필요).
- `sys.stdout.isatty()`가 False이거나 `NO_COLOR`가 설정되어 있으면 색을 끕니다. Level 단어와 load bar만으로도 같은 정보를 읽을 수 있습니다.
- 고정 폭으로 먼저 채운 뒤 색을 입힙니다 (정렬 유지). 표 안 지명은 영어만 씁니다.
- Load bar는 10칸이 한계의 100%이고, 넘으면 `+`를 붙입니다.

ANSI 코드: EASY `32`, MODERATE `33`, HARD `38;5;208`, PUSH `1;31`, WALK `1;97;41`. 언덕 이름은 bold, 머리글과 구분선은 dim(`2`)입니다.

### 3.2 Mock output (기본 프로필, Main Gate → N1)
```
┌──────────────────────────────────────────────────────────────┐
│  KAIST Campus Gear Advisor                                   │
└──────────────────────────────────────────────────────────────┘
Rider profile (Enter = default)
  Weight [kg]  (73) :
  Fitness 1-4  (2)  :   1 beginner  2 average  3 fit  4 trained
  Rider 73 kg, average | limit 146 W | reserve 10.2 kJ
  Bike  21-speed 28/38/48 x 14-28, 700x35c, 14 kg

Locations
   1 Main Gate (정문)             6 Auditorium E15 (대강당)
   2 Duck Pond (오리연못)         7 N1 Building
   3 Library E9 (학술문화관)      8 Sports Complex N3 (스포츠컴플렉스)
   4 Student Center N13 (태울관)  9 KAIMARU N11 (카이마루)
   5 Creative Learning E11       10 Dormitory (북측 기숙사)
Start: 1
End  : 7

ROUTE   Main Gate > Duck Pond > E11 > Auditorium > N1
        960 m | climb +30.8 m | 5 min 24 s | 10.7 km/h avg | walk 0 m

SEGMENT PLAN                                  limit 146 W | peak 292 W
 #  Segment                Dist  Grade  Gear  km/h  rpm  Power/Limit  Load         Reserve  Time  Level
─────────────────────────────────────────────────────────────────────────────────────────────────────────
 1  Main Gate > Duck Pond  320m  +0.5%  2-4   17.3   70   95 / 146 W  ██████░░░░     100%    67s  MODERATE
 2  Duck Pond > E11        260m  +1.5%  1-5   14.2   70  102 / 146 W  ███████░░░     100%    66s  MODERATE
 3  AUDITORIUM HILL *      120m  +7.5%  1-1    6.9   53  145 / 146 W  █████████░     100%    63s  HARD
 4  Auditorium Plaza        30m   0.0%  1-1    9.1   70   24 / 146 W  █░░░░░░░░░     100%    12s  EASY
 5  AUDITORIUM > N1 HILL * 140m +11.0%  1-1    5.2   40  153 / 146 W  ██████████+     93%    97s  PUSH
 6  N1 Approach             90m  +1.0%  2-4   17.3   70  116 / 146 W  ███████░░░      99%    19s  MODERATE
─────────────────────────────────────────────────────────────────────────────────────────────────────────
 * hard hill    Gear F-R: 1-1 = lightest    Reserve = short-term energy left after the segment

RIDE GUIDE  (3 shifts)
 START   Begin in 2-4.
 @320 m  Duck Pond: shift down to 1-5 (front 2>1, rear 4>5).
 @580 m  BEFORE the Auditorium hill: shift to 1-1 (rear 5>1) while the road is still gentle.
         Tip: stand on the pedals if your legs stall (53 rpm).
 @700 m  Plaza (30 m): stay in 1-1, spin easy - recover for the next hill.
 @730 m  AUDITORIUM > N1 HILL: build speed on the plaza, then hold a steady 40 rpm.
         Tip: stand up for the last 30 m. Uses 7 % of your reserve.
 @870 m  Top: shift up to 2-4 (front 1>2, rear 1>4).

RESULT  Rideable all the way - no walking.
        Peak load 105 % (segment 5) | lowest reserve 93 % | 3 shifts

Save plot? (y/n): y   -> route_plan.png
Another route? (y/n): n
```

Beginner(110 W)도 5번 구간을 PUSH(reserve 59% 남음)로 올라갑니다.

WALK 예시 (15%, 300 m):
```
 5  STEEP TEST HILL *      300m +15.0%  WALK   4.0    -  204 / 146 W  ██████████+      -     270s  WALK
 @... m  Walk 300 m (about 4.5 min): needs 12.0 kJ above your limit, you have 10.2 kJ.
```

### 3.3 Figure spec — `route_plan.png`
- **크기:** 10 × 5.6 in (16:9), 200 dpi, 흰 배경, `matplotlib.use("Agg")`, `constrained_layout=True`
- **레이아웃:** x축을 공유하는 2단, 높이 비 4:1
  - **위 (elevation profile):** 고도선은 `#222222`, 1.8 pt. 아래를 구간별 난이도 색으로 채웁니다 (alpha 0.85, WALK는 `hatch="//"`). y 범위는 최저 − 3 m부터 최고 + 8 m.
  - **아래 (gear strip):** 구간별 사각형. front 1은 `#D9D9D9`, 2는 `#A6A6A6`, 3은 `#737373`. 가운데에 기어 라벨, 10 pt bold (30 m 미만 구간은 생략).
- **Shift markers:** 두 패널을 관통하는 세로 점선 (`#222222`, 0.8 pt). 위쪽에 "▼ 1-1" / "▲ 2-4", 9 pt.
- **Hill annotations:** 네 언덕마다 "Auditorium Hill 7.5%" 형식으로 10 pt bold, 지시선 0.6 pt.
- **Node 이름:** 경유 노드 위치에 `#555555`, 9 pt.
- **제목 (왼쪽 정렬):** "Main Gate → N1" 15 pt bold. 부제 "960 m · +30.8 m · 5 min 24 s · average rider (146 W)" 11 pt `#555555`.
- **범례:** 위 패널 오른쪽 위, 테두리 없이 `ncol=5`.
- **축:** 위·오른쪽 spine 제거, y grid만 `#E6E6E6`. 글꼴은 DejaVu Sans, 라벨은 영어만.
- matplotlib이 없으면 "plot skipped"만 출력하고 계속합니다.

---

## 4. Code Structure

### 4.1 Files
```
Final_project/
  main.py            # CLI menus, input validation, orchestrates
  physics.py         # power / speed / grade formulas (pure functions)
  campus_map.py      # Segment, load_campus, shortest_path, path_to_segments
  gear_planner.py    # SegmentPlan, RoutePlan, gear ladder, select_gear, reserve, tips
  report.py          # colorize, load_bar, format_report, save_plot
  data/campus.json   # nodes + edges (hand-built)
  data/defaults.json # rider, fitness table, bike spec
  tests/             # test_physics, test_campus_map, test_gear_planner,
                     # test_report, test_integration, test_system, steep_map.json
```

### 4.2 Key functions
- **physics.py:** `grade_from_elevation(d, e0, e1)`, `required_power(v, grade, mass)`, `speed_from_cadence(rpm, ratio, circ)`, `cadence_from_speed(v, ratio, circ)`
- **campus_map.py:** `Segment` dataclass (`grade` property), `load_campus(path)`, `selectable_locations(campus)`, `shortest_path(campus, a, b)` (Dijkstra, `heapq`, 경로 없으면 `ValueError`), `path_to_segments(campus, path)`
- **gear_planner.py:** `SegmentPlan` (`gear, speed, cadence, power, load, reserve_after_j, time, level`), `RoutePlan` (totals, `shift_count`), `build_gear_ladder(bike)`, `select_gear(segment, ladder, mass, p_limit, reserve_j)`, `smooth_shifts(plans)`, `ride_tips(plan)`, `plan_route(segments, rider, bike)`
- **report.py:** `colorize(text, level, enabled)`, `load_bar(load)`, `format_report(plan) -> str`, `save_plot(plan, path)`. 문자열만 return하고, `print`는 `main.py`에서만 합니다.
- **main.py:** `ask_float(prompt, default, lo, hi)`, `ask_choice(prompt, n)`, `main()`

### 4.3 campus.json
```json
{
  "nodes": [
    {"id": "aud_base", "name_en": "E11", "name_ko": "창의학습관", "elevation_m": 55.5, "selectable": true},
    {"id": "auditorium", "name_en": "Auditorium", "name_ko": "대강당", "elevation_m": 64.5, "selectable": true}
  ],
  "edges": [
    {"from": "aud_base", "to": "auditorium", "distance_m": 120, "name": "AUDITORIUM HILL", "hard_hill": true}
  ]
}
```
edge는 양방향입니다. 경사는 진행 방향으로 계산하므로 역방향은 자동으로 내리막이 됩니다. 경사가 바뀌는 언덕은 중간 노드(`"selectable": false`)로 나눕니다.

### 4.4 Data-flow diagram
```mermaid
flowchart LR
    U[User input<br/>weight, fitness, start, end] --> M[main.py<br/>CLI menus]
    D1[(defaults.json<br/>rider + bike)] --> M
    D2[(campus.json<br/>nodes + edges)] --> C[campus_map.py<br/>shortest_path<br/>path_to_segments]
    M -->|start, end| C
    C -->|list of Segment| G[gear_planner.py<br/>select_gear<br/>reserve tracking<br/>ride_tips]
    M -->|rider, bike| G
    P[physics.py<br/>required_power<br/>speed_from_cadence] <-->|formulas| G
    G -->|RoutePlan| R[report.py<br/>colored table<br/>ride guide, plot]
    R --> O1[Terminal]
    R --> O2[route_plan.png]
```
**Key message:** *"One-way data flow: Segment list → RoutePlan → text/plot. physics.py knows nothing about maps or gears, so each module is testable alone."*

### 4.5 구현 순서 (단계마다 Git commit)
1. `physics.py`와 테스트
2. `campus.json`(placeholder), `campus_map.py`와 테스트
3. `gear_planner.py`: ladder, select_gear, reserve와 테스트
4. `smooth_shifts`, `ride_tips`, `plan_route`, integration test
5. `report.py`, `main.py`, system test
6. 실측 데이터로 교체, 실주행 비교, 상수 보정

---

## 5. Unit Test Plan (`python -m unittest discover tests`)
기본 상수: m = 87 kg, 둘레 2.168 m

| ID | Function | Input | Expected |
|---|---|---|---|
| U1 | `grade_from_elevation` | 120 m, 55.5 → 64.5 | 0.075 |
| U2 | 〃 | 역방향 | −0.075 |
| U3 | `required_power` | 평지, 15 km/h | 55.1 W ±0.5 |
| U5 | 〃 | +5%, 10 km/h | 152.0 W ±0.5 |
| U6 | 〃 | v = 0 | 0 W |
| U7 | `speed_from_cadence` | 70 rpm, ratio 1.00 | 2.529 m/s |
| U10 | `build_gear_ladder` | 기본 bike | 12개, 오름차순, 1-1 (1.00) … 3-7 (3.43) |
| U12 | `shortest_path` | A–B 100, B–C 100, A–C 250 | `[A, B, C]` |
| U13 | 〃 | 연결 안 된 노드 | `ValueError` |
| U15 | `select_gear` | 평지 0.5%, 320 m | 2-4, 70 rpm, MODERATE |
| U16 | 〃 | +7.5%, 120 m | 1-1, 53 rpm, 145 W, HARD, reserve 미사용 |
| U17 | 〃 | +11%, 140 m, reserve 10.2 kJ | 1-1, 40 rpm, 153 W, PUSH, reserve 0.71 kJ 감소 |
| U18 | 〃 | +15%, 300 m | WALK (12.0 > 10.2 kJ) |
| U19 | 〃 | +25%, 30 m | WALK (326 W > 292 W) |
| U20 | 〃 | −5% | COAST, 0 W |
| U21 | `smooth_shifts` | [2-4, 1-1, 2-4(30 m), 1-1] | 30 m 구간이 1-1, 변속 1회 |
| U22 | reserve 회복 | PUSH 뒤 116 W로 19 s | +0.56 kJ, 100% 넘지 않음 |
| U25 | `plan_route` | beginner, 11%/140 m 언덕 3연속 | PUSH, PUSH, WALK |
| U26 | `colorize` | enabled=False | ANSI 코드 없는 문자열 |
| U27 | `ride_tips` | PUSH 포함 plan | "BEFORE the slope", "Stand up" 포함 |
| U24 | `ask_float` (mock) | "abc", "-5", "70" | 두 번 다시 묻고 70.0 |

---

## 6. Integration Test Plan
| Interface | Data | Check |
|---|---|---|
| campus.json → campus_map | JSON → graph | 모든 edge의 노드 존재, 거리 > 0, selectable 노드 연결 |
| campus_map → gear_planner | `list[Segment]` | 구간 연속성 (end = 다음 start), 방향에 맞는 경사 부호 |
| physics ↔ gear_planner | v, P (SI 단위) | m/s ↔ km/h, 소수 ↔ % 단위 일관성 |
| gear_planner → report | `RoutePlan` | 표 행 수 = 구간 수, guide 변속 수 = `shift_count` |

- **IT1 (map → planner → report), Main Gate → N1:**
  - 거리 합 = 경로 길이, Σ고도차 = 도착 고도 − 출발 고도
  - WALK가 아닌 구간에서 `P ≤ P_peak`, 모든 구간에서 `reserve ≥ 0`
  - 40 m 미만 구간 경계에서 변속 없음
  - 출력에 "AUDITORIUM HILL"과 해당 팁이 들어 있음
- **IT2:** fitness 1 → 3으로 올리면 WALK·PUSH 구간 수와 총 시간이 늘지 않는다.
- **IT3:** 역방향(N1 → Main Gate)에서 언덕이 COAST로 나온다.

---

## 7. System Test Plan
`unittest.mock.patch("builtins.input", ...)`로 `main()`을 실행하거나 `python main.py < tests/inputs/st1.txt`로 실행합니다.

| ID | Scenario | Pass criteria | Req |
|---|---|---|---|
| ST1 | Main Gate → Sports Complex | 언덕 행 존재, 직전에 shift-down 지시 | FR3, 4, 8 |
| ST2 | Main Gate → Auditorium | 언덕이 1-1 근처, FR5 만족 | FR4, 5 |
| ST3 | Auditorium → N1, average와 beginner | 둘 다 PUSH(WALK 아님), beginner의 reserve가 더 낮음 | FR5, 6 |
| ST4 | Student Center → KAIMARU | KAIMARU 언덕 행과 팁 존재 | FR4, 8 |
| ST5 | N1 → Main Gate | COAST 존재, 정방향보다 빠름 | FR4 |
| ST6 | `steep_map.json` (15%, 300 m) | WALK와 이유 출력 | FR6 |
| ST7 | 잘못된 입력 ("abc", 99, start = end) | 죽지 않고 정상 완료 | FR1, 2 |
| ST8 | plot "y" | PNG 생성, 크기 > 0 | FR9 |
| ST9 | `python main.py > out.txt` | ANSI 코드 없음 | FR9 |
| ST10 | 실행 시간 측정 | < 1 s | PR1 |

**불변식 (모든 ST):**
- WALK가 아닌 행에서 `P ≤ P_peak`
- reserve ≥ 0
- 총 거리 = 행 거리의 합
- 변속 지시 수 = 기어가 바뀐 횟수

### 실주행 검증
네 언덕 경로를 추천 기어로 각 2회 이상 탑니다. 구간별로 다음을 기록합니다.
- 시간 (스톱워치 랩 또는 Strava)
- 걸었는지
- 실제 사용 기어
- RPE(1–10)
- (선택) 30초 페달 회전수 × 2

| Segment | Pred. time | Actual | Error % | Pred. level | RPE | Walked? (pred/actual) |
|---|---|---|---|---|---|---|

불일치하면 W/kg, reserve J/kg, Crr 순서로 보정하고, 보정 전후를 모두 보고합니다.

**Future work:** 실주행 데이터가 쌓이면 개인 W/kg와 편한 케이던스를 회귀로 학습합니다 (data-driven personalization).

---

## 8. Slide Outline (3–4 min, 7 slides)
| # | Title | Content | Time |
|---|---|---|---|
| 1 | KAIST Campus Gear Advisor | 한 줄 요약, 캠퍼스 지도에 4개 언덕 | 15 s |
| 2 | Problem Definition | 1.1 bullet, 기어비 비교 (1.00 vs 0.63) | 45 s |
| 3 | Inputs, Outputs, Requirements | 입력 요약, **컬러 터미널 목업 + route_plan.png 나란히**, FR 요약 | 40 s |
| 4 | Solution Strategy: ride first, walk last | 파워 식, `P_limit + reserve` 그림, 5색 난이도 표, walk rule 한 줄 | 35 s |
| 5 | Code Structure | 4.4 다이어그램 크게, 모듈별 한 줄, key message | 60 s |
| 6 | Unit & Integration Tests | U7, U12, U16, U17, U18, U25 + IT1 | 20 s |
| 7 | System Test & Validation | ST 표 요약, 불변식, 실주행 비교 양식 | 25 s |

발표에서는 2, 3, 5번 슬라이드에 시간을 쓰고, 6–7번은 한두 문장으로 넘깁니다.

---

## 9. 다음에 모을 데이터 (우선순위)
1. **네 언덕의 시작·끝 고도와 길이** (경사가 바뀌면 중간 지점도). 카카오/네이버 지도 거리 재기와 Google Earth 고도를 씁니다.
2. 나머지 노드(약 10–15개)의 고도와 노드 간 거리, 자전거로 다니는 연결 관계
3. 본인 자전거: 체인링·코그 톱니 수, 타이어 표기, 무게
4. 본인 체중
5. 출처: Size Korea 평균 체중, W/kg 표, W′·P_peak, Crr·CdA
6. 실주행 기록 (구현 후)

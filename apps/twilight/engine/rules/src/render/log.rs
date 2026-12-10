use crate::cards::{CardCatalog, CardId};
use crate::country::{CountryId, Superpower};
use crate::events::scoring::{ScoringKind, SideScore, Tier};
use crate::events::{EffectResult, ScoringResult};
use crate::game::{OperationKind, Victory, VictoryReason};
use crate::log::{CoupAftermath, Event, GameLog, LogEntry, TurnEndReport};
use crate::map::WorldMap;
use crate::ops::{CoupResult, RollResult};





/// The canonical text of one entry, with no trailing whitespace — matching
/// what [`Canvas::render`] would emit for the same row, since both trim
/// trailing spaces the same way.
pub fn log_entry_line(map: &WorldMap, cards: &CardCatalog, entry: &LogEntry) -> String {
    let (action, detail) = action_and_detail(map, cards, entry);
    let line = format!(
        "{} · {} · {} · {}  {detail}",
        format!("Ход {}", entry.turn),
        ar_tag(entry.action_round),
        side_label(entry.side),
        action,
    );
    line.trim_end().to_string()
}

/// The whole log as plain text: two `#`-prefixed header lines (so a parser
/// can skip them, and a reader gets a legend), then one [`log_entry_line`]
/// per entry. What `export` writes.
pub fn log_text(map: &WorldMap, cards: &CardCatalog, log: &GameLog) -> String {
    header_lines()
        .into_iter()
        .chain(log.entries().iter().map(|e| log_entry_line(map, cards, e)))
        .collect::<Vec<_>>()
        .join("\n")
}

fn header_lines() -> Vec<String> {
    vec!["# Сумеречная борьба. Журнал партии".to_string(), "# Ход · раунд · сторона · действие · результат".to_string()]
}

fn side_label(side: Option<Superpower>) -> String {
    side.map(|s| s.to_string()).unwrap_or_else(|| "----".to_string())
}

/// The action keyword and the detail text for one entry. Split out from
/// [`log_entry_line`] so [`render_log`] can style the two parts
/// differently without duplicating the match.
pub(super) fn action_and_detail(map: &WorldMap, cards: &CardCatalog, entry: &LogEntry) -> (&'static str, String) {
    match &entry.event {
        // The first thing a turn does — logged, once irrevocable, before
        // the operation it funds has necessarily closed (see
        // `Game::log_card_selected`'s own doc for exactly when).
        Event::Selected { card } => ("Карта", selected_detail(cards, *card)),
        // The placement analogue of a resolved roll: its own "Влияние"
        // line, pushed just before the `Closed` entry that reports whether
        // it was confirmed or cancelled.
        Event::Placed { countries } => ("Влияние", placed_detail(map, countries)),
        Event::Realign(result) => {
            let side = entry.side.expect("a realignment roll is always stamped with the acting side");
            ("Смена влияния", realign_detail(map, side, result))
        }
        Event::Coup(result) => {
            let side = entry.side.expect("a coup attempt is always stamped with the acting side");
            ("Переворот", coup_detail(map, side, result))
        }
        Event::CoupAftermath(aftermath) => ("Последствия", aftermath_detail(aftermath)),
        Event::Closed { kind, committed, rolls, ops_spent, ops_total } => {
            let action = if *committed { "Подтверждение" } else { "Отмена" };
            (action, closed_detail(*kind, *rolls, *ops_spent, *ops_total))
        }
        Event::Triggered { card, vp_delta, vp_after } => {
            ("Действие события", format!("{} · {vp_delta:+} ПО, общий счёт {vp_after}", cards.card(*card).name))
        }
        Event::Pass => ("Пропуск", String::new()),
        Event::Edit { country, side, before, after } => ("Изменение", edit_detail(map, *country, *side, *before, *after)),
        Event::Note(text) => ("Запись", text.clone()),
        Event::Scored { result, vp_after } => ("Подсчёт", scored_detail(map, cards, result, *vp_after)),
        Event::EventResolved { result, vp_after } => ("Событие", event_detail(map, cards, result, *vp_after)),
        Event::War { result, vp_after } => ("Война", war_detail(map, cards, result, *vp_after)),
        Event::Space { result, vp_after } => ("Космическая гонка", space_detail(cards, result, *vp_after)),
        Event::Trap(r) => ("Ловушка", format!("{} · {} сбрасывает «{}». Бросок {}, нужно 4 или меньше. {}", cards.card(r.trap).name, r.side, cards.card(r.discarded).name, r.roll, if r.escaped { "Выход из ловушки" } else { "Ловушка продолжает действовать" })),
        Event::Defused { side, country } => ("Урегулирование", format!("{side} снимает 2 влияния. Место — {}. Карибский кризис завершён", map.country(*country).name)),
        Event::GameOver(victory) => ("Итог партии", game_over_detail(*victory)),
        Event::TurnEnd(report) => ("Конец хода", turn_end_detail(report)),
        Event::Headline { ussr, us, first, cancelled } => ("Заголовки", headline_detail(cards, *ussr, *us, *first, *cancelled)),
        Event::FinalScoring { results, china, vp_after } => ("Итоговый подсчёт", final_scoring_detail(results, *china, *vp_after)),
        Event::HeldDiscard { card } => match card {
            Some(card) => ("Сброс", format!("Высадка на Луне · сброс карты «{}»", cards.card(*card).name)),
            None => ("Сброс", "Высадка на Луне · игрок оставляет все карты в руке".to_string()),
        },
    }
}

/// `AR3`, or `HL` for the headline phase (round 0).
fn ar_tag(action_round: u8) -> String {
    if action_round == 0 { "заголовки".to_string() } else { format!("раунд {action_round}") }
}

/// `USSR Fidel · US Containment — US resolves first`, or Defectors' cancellation.
fn headline_detail(cards: &CardCatalog, ussr: Option<CardId>, us: Option<CardId>, first: Option<Superpower>, cancelled: bool) -> String {
    let name = |c: Option<CardId>| c.map_or("без карты".to_string(), |c| format!("{} ({})", cards.card(c).name, cards.card(c).ops));
    let mut text = format!("СССР — {} · США — {}", name(ussr), name(us));
    if cancelled {
        text.push_str(". Перебежчики отменяют заголовок СССР");
    } else if let Some(side) = first {
        text.push_str(&format!(". Первой разыгрывает событие сторона {side}"));
    }
    text
}

/// `Europe +3, Asia -2, … · China Card +1 USSR · final -4`.
fn final_scoring_detail(results: &[(crate::events::ScoringResult, i8)], china: Option<Superpower>, vp_after: i8) -> String {
    let mut parts: Vec<String> = results
        .iter()
        .map(|(r, _)| match &r.kind {
            crate::events::scoring::ScoringKind::Region { region, .. } => format!("{region} {:+}", r.vp_delta),
            crate::events::scoring::ScoringKind::SoutheastAsia { .. } => format!("Юго-Восточная Азия {:+}", r.vp_delta),
        })
        .collect();
    if let Some(side) = china {
        parts.push(format!("Карта Китая · +1 ПО для {side}"));
    }
    parts.push(format!("Итог {vp_after} ПО"));
    parts.join(" · ")
}

/// `mil ops US 2 USSR 4 vs DEFCON 3 → +1 VP (now 3) · DEFCON 3→4 · 14 cards join · dealt US 5, USSR 4`.
fn turn_end_detail(report: &TurnEndReport) -> String {
    let mut parts = vec![format!("Военные операции США {} и СССР {} при ДЕФКОН {}", report.mil_ops.0, report.mil_ops.1, report.defcon)];
    if report.vp_delta != 0 {
        parts.push(format!("{:+} ПО, общий счёт {}", report.vp_delta, report.vp_after));
    }
    if let Some((before, after)) = report.defcon_change {
        parts.push(format!("DEFCON {before}→{after}"));
    }
    if report.added > 0 {
        parts.push(format!("Карт добавлено в колоду — {}", report.added));
    }
    if report.dealt != (0, 0) {
        let reshuffle = if report.reshuffled { ", сброс перемешан" } else { "" };
        parts.push(format!("Получено карт — США {}, СССР {}{reshuffle}", report.dealt.0, report.dealt.1));
    }
    parts.join(" · ")
}

fn ops_str(spent: u8, total: u8) -> String {
    if spent == total {
        format!("{spent} ОП")
    } else {
        format!("{spent} из {total} ОП")
    }
}

/// The card named, with its ops value — e.g. `Fidel (2 ops)`.
fn selected_detail(cards: &CardCatalog, card: CardId) -> String {
    let card = cards.card(card);
    format!("{} ({} ОП)", card.name, card.ops)
}

/// `Event::Placed` is only ever pushed with at least one country (see its
/// own doc), so there's no empty case to render here.
fn placed_detail(map: &WorldMap, countries: &[(CountryId, u8)]) -> String {
    countries.iter().map(|&(id, n)| format!("{} +{n}", map.country(id).name)).collect::<Vec<_>>().join(", ")
}

fn closed_detail(kind: OperationKind, rolls: u8, spent: u8, total: u8) -> String {
    let ops = ops_str(spent, total);
    match kind {
        OperationKind::Realign => {
            let noun = match rolls { 1 => "бросок", 2..=4 => "броска", _ => "бросков" };
            format!("Смена влияния · {rolls} {noun} · {ops}")
        }
        OperationKind::Coup => format!("Переворот · {ops}"),
        OperationKind::Influence => format!("Размещение влияния · {ops}"),
    }
}

/// Every number tagged with where it came from: `d6:` is only ever the
/// actual die, `mod:` is the board-derived modifier total, `sum:` is the
/// two added together — so a reader (or a parser) never has to guess which
/// number in `4+1=5` was rolled and which came from the board.
fn realign_detail(map: &WorldMap, side: Superpower, result: &RollResult) -> String {
    let opponent = side.opponent();
    let country = &map.country(result.target).name;
    let acting_sum = result.acting_die as i16 + result.acting_mods.total() as i16;
    let opposing_sum = result.opposing_die as i16 + result.opposing_mods.total() as i16;
    let outcome = match result.loser {
        None => "ничья".to_string(),
        Some(loser) => format!("{loser} -{}", result.removed),
    };
    format!(
        "{country} · {side} бросок {}, поправка {:+}, сумма {acting_sum}. {opponent} бросок {}, поправка {:+}, сумма {opposing_sum}. Итог — {outcome}",
        result.acting_die,
        result.acting_mods.total(),
        result.opposing_die,
        result.opposing_mods.total(),
    )
}

/// Same tagging discipline as [`realign_detail`]: `d6:` the die, `ops:`
/// the card's operation points, `target:` the number to beat (with its
/// `stability x2` derivation spelled out), `sum:` the two dice/ops added.
fn coup_detail(map: &WorldMap, side: Superpower, result: &CoupResult) -> String {
    let opponent = side.opponent();
    let country = &map.country(result.target).name;
    let stability = map.country(result.target).stability;
    let sum = result.die as i16 + result.ops as i16 + result.modifier as i16;
    let modifier = if result.modifier == 0 { String::new() } else { format!(", поправка {:+}", result.modifier) };
    let outcome = if !result.success() {
        "неудача".to_string()
    } else {
        match (result.removed, result.added) {
            (removed, 0) => format!("перевес {} · {opponent} −{removed}", result.margin),
            (0, added) => format!("перевес {} · {side} +{added}", result.margin),
            (removed, added) => format!("перевес {} · {opponent} −{removed}, {side} +{added}", result.margin),
        }
    };
    format!(
        "{country} · бросок {} + {} ОП{modifier} = {sum}. Порог {} (стабильность {stability} × 2). Итог — {outcome}",
        result.die, result.ops, result.target_number,
    )
}

/// `DEFCON 4→3, +1 VP (now -2)` — whatever a coup set off besides its own
/// board result.
fn aftermath_detail(aftermath: &CoupAftermath) -> String {
    let mut parts = Vec::new();
    if let Some((before, after)) = aftermath.mil_ops {
        parts.push(format!("Военные операции {before} → {after}"));
    }
    if let Some((before, after)) = aftermath.defcon {
        parts.push(format!("DEFCON {before}→{after}"));
    }
    if aftermath.defcon_spared {
        parts.push("Атомные подлодки сохраняют уровень ДЕФКОН".to_string());
    }
    if let Some((delta, vp_after)) = aftermath.vp {
        parts.push(format!("{delta:+} ПО, общий счёт {vp_after}"));
    }
    parts.join(", ")
}

fn edit_detail(map: &WorldMap, country: CountryId, side: Superpower, before: u8, after: u8) -> String {
    format!("{} {side} {before} -> {after}", map.country(country).name)
}

fn tier_label(tier: Tier) -> &'static str {
    match tier {
        Tier::None => "нет присутствия",
        Tier::Presence => "присутствие",
        Tier::Domination => "доминирование",
        Tier::Control => "контроль",
    }
}

/// One side's own slice of a region scoring line — e.g. `US 7 (dom, 2 BG,
/// 1 adj)` — omitting the battleground/adjacency parentheticals whenever
/// they're zero, the same "don't show a contribution that didn't apply"
/// rule `realign::Modifiers::reasons` follows.
fn side_breakdown(side: Superpower, score: &SideScore) -> String {
    let mut parts = vec![tier_label(score.tier).to_string()];
    if score.battleground_vp > 0 {
        parts.push(format!("за ключевые страны +{}", score.battleground_vp));
    }
    if score.adjacency_vp > 0 {
        parts.push(format!("за соседство +{}", score.adjacency_vp));
    }
    format!("{side} {} ({})", score.total(), parts.join(", "))
}

/// `result.vp_delta` and `vp_after` are both carried on the `Scored`
/// entry itself (see its own doc) rather than recomputed here — this
/// only has to format them.
fn scored_detail(map: &WorldMap, cards: &CardCatalog, result: &ScoringResult, vp_after: i8) -> String {
    let name = &cards.card(result.card).name;
    let body = match &result.kind {
        ScoringKind::Region { region, us, ussr } => {
            format!("{region}: {} · {}", side_breakdown(Superpower::Us, us), side_breakdown(Superpower::Ussr, ussr))
        }
        ScoringKind::SoutheastAsia { controlled } if controlled.is_empty() => "ни одна страна не контролируется".to_string(),
        ScoringKind::SoutheastAsia { controlled } => controlled
            .iter()
            .map(|&(id, side, vp)| format!("{} {side}+{vp}", map.country(id).name))
            .collect::<Vec<_>>()
            .join(", "),
    };
    let modifiers: String = result.modifiers.iter().map(|&c| format!(" [{}]", cards.card(c).name)).collect();
    format!("{name} · {body}{modifiers}. Изменение {:+} ПО, общий счёт {vp_after}", result.vp_delta)
}

/// `Fidel: Cuba US 1→0, Cuba USSR 0→3 · +2 VP (now 5)` — only the parts
/// the card actually changed, so a VP-only card is just its VP.
fn event_detail(map: &WorldMap, cards: &CardCatalog, result: &EffectResult, vp_after: i8) -> String {
    let mut parts: Vec<String> = result
        .influence
        .iter()
        .map(|c| format!("{} {} {}→{}", map.country(c.country).name, c.side, c.before, c.after))
        .collect();
    if let Some((before, after)) = result.defcon {
        parts.push(format!("DEFCON {before}→{after}"));
    }
    if result.mil_ops != 0 {
        parts.push(format!("{} · военные операции {:+}", result.player, result.mil_ops));
    }
    if let Some(contest) = &result.contest {
        parts.push(format!("Броски — {}", crate::events::choice::describe_contest(contest)));
    }
    for &(side, card) in &result.discards {
        parts.push(format!("{side} сбрасывает «{}»", cards.card(card).name));
    }
    if let Some(play) = result.plays {
        let how = match play.how {
            crate::events::PlayAs::Event => "разыграна как событие",
            crate::events::PlayAs::Either => "разыграна как событие или за ОП",
            crate::events::PlayAs::Ops => "разыграна за ОП",
        };
        parts.push(format!("{} {how}", cards.card(play.id).name));
    }
    for &card in &result.pile_discards {
        parts.push(format!("{} сбрасывает вытянутую карту «{}»", Superpower::Us, cards.card(card).name));
    }
    if !result.returns.is_empty() {
        parts.push(format!("Возвращено в колоду карт — {}", result.returns.len()));
    }
    if let Some((side, n)) = result.redraw {
        parts.push(format!("{side} берёт карт — {n}"));
    }
    for &(side, card) in &result.takes {
        parts.push(format!("{side} берёт из сброса «{}»", cards.card(card).name));
    }
    if let Some(reveal) = &result.reveals {
        let names: Vec<&str> = reveal.cards.iter().map(|&c| cards.card(c).name.as_str()).collect();
        parts.push(format!("Рука {} — {}", reveal.side, if names.is_empty() { "пусто".to_string() } else { names.join(", ") }));
    }
    if let Some(t) = &result.china {
        parts.push(format!("Карта Китая → {} ({})", t.to, if t.face_up { "открыта" } else { "закрыта" }));
    }
    if let Some((side, from, to)) = result.space {
        parts.push(format!("{side} · космическая гонка {from} → {to} ({})", crate::space::space_box(to).name));
    }
    if result.vp_delta != 0 {
        parts.push(format!("{:+} ПО, общий счёт {vp_after}", result.vp_delta));
    }
    if let Some(effect) = &result.ongoing {
        let line = super::ongoing_effect_line(effect);
        parts.push(format!("До конца хода — {}", line.split_once(": ").map_or(line.as_str(), |(_, rest)| rest)));
    }
    let body = if parts.is_empty() { "без изменений".to_string() } else { parts.join(", ") };
    format!("{}: {body}", result.name(cards))
}

/// `Duck and Cover → Animal in Space: d6:2 need:≤4 — box 2, +0 VP (now -3)`,
/// tagged like every other roll line.
fn space_detail(cards: &CardCatalog, result: &crate::space::SpaceResult, vp_after: i8) -> String {
    let target = result.target();
    let outcome = if result.success {
        let vp = if result.vp_delta != 0 { format!(", {:+} ПО, общий счёт {vp_after}", result.vp_delta) } else { String::new() };
        format!("переход на деление {}{vp}", result.from + 1)
    } else {
        format!("жетон остаётся на делении {}", result.from)
    };
    format!("{} → {} · бросок {}, нужно {} или меньше · {outcome}", cards.card(result.card).name, target.name, result.roll, result.max_roll)
}

/// `Korean War → South Korea: d6:4 mod:-1 need:4+ → fails ...`, tagged like
/// every other roll line.
fn war_detail(map: &WorldMap, cards: &CardCatalog, result: &crate::events::WarResult, vp_after: i8) -> String {
    let mut parts = vec![format!(
        "{} → {} · {}. Бросок {}, поправка {:+}, сумма {}, нужно от {} · {}",
        cards.card(result.card).name,
        map.country(result.target).name,
        result.side,
        result.die,
        result.modifier.total(),
        result.modified(),
        result.success_min,
        if result.success { "победа" } else { "неудача" },
    )];
    for c in &result.influence {
        parts.push(format!("{} {} {}→{}", map.country(c.country).name, c.side, c.before, c.after));
    }
    if result.vp_delta != 0 {
        parts.push(format!("{:+} ПО, общий счёт {vp_after}", result.vp_delta));
    }
    parts.push(format!("{} · военные операции +{}", result.side, result.mil_ops));
    parts.join(", ")
}

fn game_over_detail(victory: Victory) -> String {
    let reason = match victory.reason {
        VictoryReason::Vp => "победные очки",
        VictoryReason::EuropeControl => "контроль Европы",
        VictoryReason::Defcon => "DEFCON 1",
        VictoryReason::Wargames => "Wargames",
        VictoryReason::CubanMissileCrisis => "Cuban Missile Crisis",
        VictoryReason::HeldScoringCard => "у соперника осталась карта подсчёта",
        VictoryReason::FinalScoring => "итоговый подсчёт",
    };
    match victory.side {
        Some(side) => format!("Победа {side} · {reason}"),
        None => format!("Ничья · {reason}"),
    }
}

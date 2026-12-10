use Superpower::{Us, Ussr};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::io;
use twilight_struggle::{
    Action, Ai, CHINA_CARD, CardCatalog, CardId, CountryId, Dice, Game, HeuristicAi, Operation,
    OperationKind, Superpower, WorldMap,
};

#[derive(Clone, Debug, Serialize, Deserialize)]
struct Move {
    side: Superpower,
    key: String,
}

#[derive(Deserialize)]
struct Request {
    seed: String,
    moves: Vec<Move>,
    bot: Option<Superpower>,
    scenario: Option<Value>,
}

struct Table {
    map: WorldMap,
    cards: CardCatalog,
    game: Game,
    dice: Dice,
}

impl Table {
    fn new(seed: u64, scenario: Option<Value>) -> Result<Self, String> {
        let map = WorldMap::standard().expect("standard board");
        let cards = CardCatalog::standard().expect("Deluxe deck");
        let mut dice = Dice::from_seed(seed);
        let game = if let Some(position) = scenario {
            let start = twilight_struggle::Scenario::from_json(&map, &cards, &position.to_string()).map_err(|e| e.to_string())?;
            Game::from_scenario(&start)
        } else { Game::new_game(&map, &cards, &mut dice) };
        Ok(Self {
            map,
            cards,
            game,
            dice,
        })
    }

    fn settle(&mut self) {
        while self.game.winner().is_none() && self.game.settlement_due() {
            self.game.settle(&self.map, &self.cards, &mut self.dice);
        }
    }

    fn defuses(&self, side: Superpower) -> Vec<CountryId> {
        let g = &self.game;
        if g.winner().is_some()
            || matches!(g.operation(), Some(Operation::Influence(_) | Operation::Event(_)))
            || g.status().effects.cuban_missile_crisis != Some(side.opponent())
        {
            return vec![];
        }
        let names: &[&str] = if side == Us {
            &["West Germany", "Turkey"]
        } else {
            &["Cuba"]
        };
        names
            .iter()
            .filter_map(|s| self.map.id_by_name(s))
            .filter(|&id| g.board().influence(id, side) >= 2)
            .collect()
    }

    fn apply(&mut self, step: &Move) -> Result<(), String> {
        if let Some(name) = step.key.strip_prefix("defuse/") {
            let id = self
                .defuses(step.side)
                .into_iter()
                .find(|&id| self.map.country(id).name == name)
                .ok_or("Недоступная страна для урегулирования кризиса")?;
            self.game
                .defuse_crisis(&self.map, id)
                .map_err(|e| e.to_string())?;
        } else {
            if self.game.decider() != step.side {
                return Err("Сейчас ход соперника".into());
            }
            let legal = self.game.legal_actions(&self.map, &self.cards);
            let action = legal
                .into_iter()
                .find(|a| format!("{a:?}") == step.key)
                .ok_or("Действие недоступно")?;
            self.game
                .apply(action, &self.map, &self.cards, &mut self.dice)
                .map_err(|e| e.to_string())?;
        }
        self.settle();
        Ok(())
    }

    fn card(&self, id: CardId) -> Value {
        let c = self.cards.card(id);
        json!({"id":id.number(), "name":c.name,"ops":c.ops,"side":format!("{:?}", c.side),
            "text":c.text,"scoring":c.scoring,"star":c.removed_after_event})
    }

    fn action(&self, a: Action) -> Value {
        use Action::*;
        let key = format!("{a:?}");
        let card = |id: CardId, label: &str| json!({"key":key,"card":id.number(),"label":label});
        let country = |id: CountryId, label: &str| json!({"key":key,"country":self.map.country(id).name,"label":label});
        let label = match a {
            PlayCard(id) => return card(id, "Разыграть карту"),
            Headline(id) => return card(id, "Выбрать заголовок"),
            Escape(id) => return card(id, "Сбросить и бросить кубик"),
            DiscardHeld(Some(id)) => return card(id, "Сбросить карту"),
            DiscardHeld(None) => "Оставить карты",
            Place(id) => return country(id, "Добавить влияние"),
            Unplace(id) => return country(id, "Снять влияние"),
            Roll(id) => return country(id, "Бросить кубик"),
            Begin(OperationKind::Influence) => "Разместить влияние",
            Begin(OperationKind::Realign) => "Изменить расклад сил",
            Begin(OperationKind::Coup) => "Попытка переворота",
            Event => "Разыграть событие",
            Space => "Космическая гонка",
            Confirm => "Завершить действие",
            Pass => "Пропустить",
            RollContest => "Бросить кубики",
            Settle => "Продолжить",
            ChooseMode(i) => {
                let Some(Operation::Event(e)) = self.game.operation() else {
                    unreachable!()
                };
                if e.is_multi() {
                    return json!({"key":key,"label":self.cards.card(e.pile()[i as usize]).name});
                }
                &e.modes()[i as usize].label
            }
        };
        json!({"key":key, "label":label})
    }

    fn view(&self, me: Superpower) -> Value {
        let g = &self.game;
        let s = g.status();
        let acting = me == g.decider();
        let board = if acting { g.view_board() } else { g.board() };
        let countries: Vec<_> = self.map.iter().map(|(id, c)| {
            let mut neighbors: Vec<_> = c.adjacent.iter().map(|&n| self.map.country(n).name.clone()).collect();
            neighbors.extend(c.adjacent_superpowers.iter().map(ToString::to_string));
            json!({"name":c.name,"region":c.region,"us":board.influence(id,Us),"ussr":board.influence(id,Ussr),
                "stability":c.stability,"keyState":c.battleground,"neighbors":neighbors})
        }).collect();
        let mut actions = if acting {
            g.legal_actions(&self.map, &self.cards)
                .into_iter()
                .map(|a| self.action(a))
                .collect()
        } else {
            Vec::new()
        };
        for id in self.defuses(me) {
            let name = &self.map.country(id).name;
            actions.push(json!({"key":format!("defuse/{name}"),"country":name,"label":"Урегулировать кризис"}));
        }
        let mut hand: Vec<_> = g.hand(me).iter().map(|&c| self.card(c)).collect();
        if s.china_card == me && g.card_in_play() != Some(CHINA_CARD) {
            hand.push(self.card(CHINA_CARD));
        }
        let mut tracks = vec![
            json!(["DEFCON", s.defcon.to_string()]),
            json!([
                "Космос · США / СССР",
                format!("{} / {}", s.space_race_us, s.space_race_ussr)
            ]),
            json!([
                "Военные операции · США / СССР",
                format!("{} / {}", s.military_ops_us, s.military_ops_ussr)
            ]),
            json!([
                "Карта Китая",
                format!(
                    "{} · {}",
                    if s.china_card == Us {
                        "США"
                    } else {
                        "СССР"
                    },
                    if s.china_card_face_up {
                        "открыта"
                    } else {
                        "закрыта"
                    }
                )
            ]),
        ];
        if let Some(op @ (Operation::Influence(_) | Operation::Realign(_) | Operation::Coup(_))) =
            g.operation()
        {
            tracks.push(json!(["Осталось очков", op.remaining().to_string()]));
        }
        let mut extra: Vec<String> = vec![];
        if acting {
            if let Some((_, id)) = g.headline_pick_seen() {
                extra.push(format!(
                    "Заголовок соперника — {}",
                    self.cards.card(id).name
                ));
            }
            if let Some(Operation::Event(e)) = g.operation() {
                if !e.context().is_empty() {
                    extra.push(e.context().to_owned());
                }
                if matches!(g.phase(), twilight_struggle::game::Phase::Setup) {
                    let area = if me == Us {
                        "Западная Европа"
                    } else {
                        "Восточная Европа"
                    };
                    let placed: u16 = self.map.iter().map(|(id, _)| {
                        u16::from(g.view_board().influence(id, me).saturating_sub(g.board().influence(id, me)))
                    }).sum();
                    extra.push(format!("{} · распределено {} из {}", area, placed, if me == Us { 7 } else { 6 }));
                } else if let Some(m) = e.mode() {
                    extra.push(e.modes()[m].label.clone());
                }
                if e.is_multi() {
                    extra.push(format!("Отмечено карт: {}", e.marked_count()));
                }
            }
        }
        if s.effects.hand_revealed(me.opponent()) {
            extra.push(format!(
                "Открытая рука соперника: {}",
                g.hand(me.opponent())
                    .iter()
                    .map(|&c| self.cards.card(c).name.as_str())
                    .collect::<Vec<_>>()
                    .join(", ")
            ));
        }
        for effect in s.effects.active() {
            extra.push(twilight_struggle::render::ongoing_effect_line(&effect));
        }
        for effect in s.lasting.active() {
            extra.push(twilight_struggle::render::lasting_effect_line(&effect));
        }
        let log: Vec<_> = g
            .log()
            .entries()
            .iter()
            .map(|e| twilight_struggle::render::log_entry_line(&self.map, &self.cards, e))
            .collect();
        let phase = match g.phase() {
            twilight_struggle::game::Phase::Setup => "Стартовая расстановка",
            twilight_struggle::game::Phase::Headline => "Заголовки",
            twilight_struggle::game::Phase::ActionRounds => "Раунд действий",
            twilight_struggle::game::Phase::TurnEnd => "Завершение хода",
        };
        let vp = if g.winner().is_some() {
            g.log()
                .entries()
                .iter()
                .rev()
                .find_map(|e| match &e.event {
                    twilight_struggle::Event::FinalScoring { vp_after, .. } => Some(*vp_after),
                    _ => None,
                })
                .unwrap_or(s.vp)
        } else {
            s.vp
        };
        json!({"decider":g.decider(),"turn":s.turn,"round":s.action_round,"vp":vp,"phase":phase,"hand":hand,
            "opponentCount":g.hand(me.opponent()).len(),"inPlay":g.card_in_play().map(|c|self.card(c)),
            "winner":g.winner(),"actions":actions,"board":countries,"tracks":tracks,"notes":extra,"log":log,
            "discard":g.discards().iter().map(|c|self.card(*c)).collect::<Vec<_>>(),
            "removed":g.removed_from_game().iter().map(|c|self.card(*c)).collect::<Vec<_>>()})
    }
}

fn run(req: Request) -> Result<Value, String> {
    let seed = u64::from_str_radix(&req.seed, 16).map_err(|_| "Invalid seed")?;
    let mut table = Table::new(seed, req.scenario)?;
    table.settle();
    for step in &req.moves {
        table.apply(step)?;
    }
    let mut added = vec![];
    let mut ai = HeuristicAi::from_seed(seed ^ req.moves.len() as u64);
    while table.game.winner().is_none() && Some(table.game.decider()) == req.bot {
        if added.len() >= 512 {
            return Err("Бот не смог закончить ход".into());
        }
        let side = table.game.decider();
        let legal = table.game.legal_actions(&table.map, &table.cards);
        let action = ai.choose(&table.game, &table.map, &table.cards, &legal);
        let step = Move {
            side,
            key: format!("{action:?}"),
        };
        table.apply(&step)?;
        added.push(step);
    }
    Ok(json!({"views":{"Us":table.view(Us),"Ussr":table.view(Ussr)},"added":added}))
}

fn main() {
    let result = serde_json::from_reader(io::stdin().lock())
        .map_err(|e| e.to_string())
        .and_then(run);
    match result {
        Ok(view) => println!("{view}"),
        Err(msg) => {
            eprintln!("{msg}");
            std::process::exit(1);
        }
    }
}

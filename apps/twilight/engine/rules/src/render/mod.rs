mod log;
pub use log::{log_entry_line, log_text};

pub fn ongoing_effect_line(effect: &crate::ongoing::OngoingEffect) -> String {
    use crate::ongoing::OngoingEffect as E;
    match effect {
        E::VietnamRevolts => "Восстание во Вьетнаме. СССР получает +1 ОП при расходовании всех очков в Юго-Восточной Азии".to_string(),
        E::Containment => "Политика сдерживания. У карт США +1 ОП".to_string(),
        E::RedScare { penalised } => format!("Красная угроза / Чистка. У карт стороны {penalised} −1 ОП"),
        E::NuclearSubs => "Атомные подлодки. Перевороты США в ключевых странах сохраняют ДЕФКОН".to_string(),
        E::Brezhnev => "Доктрина Брежнева. У карт СССР +1 ОП".to_string(),
        E::DeathSquads { beneficiary } => {
            format!("Эскадроны смерти. Перевороты в Центральной и Южной Америке — {beneficiary} +1, {} −1", beneficiary.opponent())
        }
        E::NorthSeaOil => "Нефть Северного моря. США могут сыграть восьмой раунд действий".to_string(),
        E::IranContra => "Иран-контрас. При смене влияния у США −1 к броску".to_string(),
        E::Chernobyl { region } => format!("Чернобыль. СССР не может тратить ОП на размещение влияния в регионе «{region}»"),
        E::YuriSamantha => "Юрий и Саманта. За каждую попытку переворота США соперник получает 1 ПО".to_string(),
        E::Salt => "Переговоры об ограничении вооружений. Все броски переворота получают −1".to_string(),
        E::U2Incident => "Инцидент с У-2. Событие «Вмешательство ООН» в этот ход принесёт СССР 1 ПО".to_string(),
        E::CubanMissileCrisis { by } => format!("Карибский кризис. При попытке переворота сторона {} проиграет. Для отмены снимите 2 влияния в указанной стране", by.opponent()),
        E::HandRevealed { side, .. } => format!("Карты стороны {side} открыты для {}", side.opponent()),
    }
}

/// One game-long event, worded like [`ongoing_effect_line`] — `NATO: US-held Europe
/// is safe from USSR coups and realignment`. Coloured by
/// [`crate::ongoing::LastingEffect::side`].
pub fn lasting_effect_line(effect: &crate::ongoing::LastingEffect) -> String {
    use crate::ongoing::LastingEffect as E;
    match effect {
        E::DeGaulle => "Де Голль. Действие НАТО не распространяется на Францию".to_string(),
        E::Nato => "НАТО. СССР не может совершать перевороты и менять расклад сил в европейских странах под контролем США".to_string(),
        E::UsJapan => "Договор США с Японией. СССР не может совершать перевороты и менять расклад сил в Японии".to_string(),
        E::Formosan => "Формозская резолюция. При контроле США Тайвань считается ключевой страной при подсчёте".to_string(),
        E::WeWillBuryYou { .. } => "Мы вас похороним. СССР получает 3 ПО, если США в следующий раунд не сыграют «Вмешательство ООН» как событие".to_string(),
        E::WillyBrandt => "Вилли Брандт. Действие НАТО не распространяется на ФРГ".to_string(),
        E::FlowerPower => "Сила цветов. СССР получает 2 ПО за каждую карту войны США, сыгранную на операции или событие".to_string(),
        E::ShuttleDiplomacy => "Челночная дипломатия. При следующем подсчёте Азии или Ближнего Востока СССР засчитывается на одну ключевую страну меньше".to_string(),
        E::Quagmire => "Трясина. Для выхода США сбрасывают карту с 2 ОП или больше и выбрасывают от 1 до 4".to_string(),
        E::BearTrap => "Медвежий капкан. Для выхода СССР сбрасывает карту с 2 ОП или больше и выбрасывает от 1 до 4".to_string(),
        E::Norad => "НОРАД. Если к концу раунда ДЕФКОН снизился до 2 и США контролируют Канаду, добавьте 1 влияние США там, где оно уже есть".to_string(),
    }
}

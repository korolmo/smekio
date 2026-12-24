# Локальные навыки Смекио

Открывай только нужный файл. При работе из родительского проекта пути начинаются с `Смекио/.agents/skills/`. Для одного вопроса достаточно одного интервью. Согласованные ответы сохраняй в требованиях, плане, [словаре](../GLOSSARY.md) или [ADR](adr/). Передачу между нумерованными чатами веди через [PROGRESS.md](PROGRESS.md).

## Мэтт Покок

Установлены 15 навыков из [mattpocock/skills](https://github.com/mattpocock/skills/tree/688f28b1fffc493a91d0d92f4a41ec1a8a853194/skills) вместе с их справочниками и настройками вызова. [Лицензия MIT](../.agents/skills/LICENSE-mattpocock). При обновлении сверяй состав с конкретным коммитом. У проекта нет зависимости от глобальной установки.

| Когда нужен навык | Открыть |
|---|---|
| Владелец просит проработать новую функцию с учётом кода и документов | [grill-with-docs](../.agents/skills/grill-with-docs/SKILL.md) объединяет [grilling](../.agents/skills/grilling/SKILL.md) и [domain-modeling](../.agents/skills/domain-modeling/SKILL.md). [Формат ADR](../.agents/skills/domain-modeling/ADR-FORMAT.md) |
| Обсуждение бизнес-идеи отдельно от кода | [grill-me](../.agents/skills/grill-me/SKILL.md) |
| Большое направление с зависимыми решениями на несколько сессий | [wayfinder](../.agents/skills/wayfinder/SKILL.md). Перед созданием задач в трекере проверь поручение владельца |
| Проверить гипотезу о поведении или интерфейсе до реализации | [prototype](../.agents/skills/prototype/SKILL.md) |
| Проектирование модуля или аудит сложившейся архитектуры | [codebase-design](../.agents/skills/codebase-design/SKILL.md), [improve-codebase-architecture](../.agents/skills/improve-codebase-architecture/SKILL.md) |
| Ревью изменений или разбор обращений в трекере | [code-review](../.agents/skills/code-review/SKILL.md), [triage](../.agents/skills/triage/SKILL.md) |
| Разбор прошедшего этапа и улучшение правил | [retro](../.agents/skills/retro/SKILL.md), [writing-for-agents](../.agents/skills/writing-for-agents/SKILL.md) |
| Отдельная временная передача контекста по запросу | [handoff](../.agents/skills/handoff/SKILL.md) |
| Подобрать метод работы или объяснить непонятное решение простыми словами | [ask-matt](../.agents/skills/ask-matt/SKILL.md), [wait-what](../.agents/skills/wait-what/SKILL.md) |

У части навыков в метаданных отключён автоматический вызов. В таком случае учитывай прямую просьбу владельца. Ссылки автора на другие команды описывают его полный каталог. Здесь установлена только указанная подборка. Переходы к публикации, трекеру, установке других пакетов и запуску агентов зависят от полномочий в текущем чате.

## Superpowers

Пять текстовых навыков из [obra/superpowers](https://github.com/obra/superpowers/tree/522986dabe61efd8bee711a6ffe30df679cf6195/skills), версия по коммиту 522986dabe61efd8bee711a6ffe30df679cf6195. [Лицензия MIT](../.agents/skills/LICENSE). В проект скопированы только Markdown и лицензия. Сценарии визуального помощника и служебные скрипты не подключены.

| Навык | Когда читать |
|---|---|
| [brainstorming](../.agents/skills/brainstorming/SKILL.md) | Выбор сценариев и обсуждение вариантов с владельцем |
| [writing-plans](../.agents/skills/writing-plans/SKILL.md) | После согласования дизайна, для разбивки сложной реализации на проверяемые задачи |
| [test-driven-development](../.agents/skills/test-driven-development/SKILL.md) | Новое поведение и регрессии. Один пример, ожидаемое падение, минимальная реализация, повторная проверка |
| [systematic-debugging](../.agents/skills/systematic-debugging/SKILL.md) | Воспроизвести сбой, изолировать причину, проверить гипотезу, добавить регрессионный тест |
| [verification-before-completion](../.agents/skills/verification-before-completion/SKILL.md) | До заявления о готовности выполнить актуальные проверки и записать результаты |

Используем подход [TDD из каталога skills.sh](https://skills.sh/mattpocock/skills/tdd). На примере замера сначала проверяем один пользовательский путь «добавил размер → вижу подпись». Следующим циклом проверяем изменение подписи. Для экспорта проверяем содержимое полученного изображения, а не только вызов функции скачивания. Отдельная установка второго TDD-навыка не нужна.

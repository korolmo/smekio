# Контрольный макет Смекио · 09

Откройте [index.html](index.html) в Chrome. Для просмотра достаточно файлов на диске, включая [знак Смекио](../outputs/Smekio.svg). Всё работает локально. Этот макет нужен для приёмки интерфейса этапа 01. Технологии приложения ещё предстоит выбрать.

1. Нажмите на ширину. Проверьте длинную подпись «12 345,6 мм» и отмените правку.
2. Откройте «Сохранить» и «Проверить, поместится ли мебель». На этом этапе сохранение открывает только превью.
3. Введите 50 см, очистите поле и введите 51 см. Максимальная глубина мебели должна стать 49 см. Сравните три ширины и вернитесь к снимку.

В этом примере ширина ниши для расчёта фиксирована на 94 см, высота на 150 см. Глубина меняется. Габариты комода и зазоры заданы условиями [спецификации](../../docs/SPEC.md). Своё фото, расстановка точек, сохранение файла и отправка в макет не входят.

## Проверка

Из каталога `Смекио/` выполните `node reference/layout-09/check.cjs` в окружении с Playwright и Google Chrome. Скрипт проверяет макет на 768 × 1024, 320 × 568, 390 × 844 и 1440 × 900. Касания эмулируются. Снимки сохраняются только при заданном пути в переменной `SMEKIO_SHOTS`. Системную клавиатуру проверяют отдельно на устройстве.

## Изображение

[niche.png](niche.png) создано встроенным ImageGen для макета. Замеры условные. Запрос для воспроизведения приведён ниже.

> Landscape 4:3 realistic interior photograph for a home measurements app. Straight-on, centered empty rectangular recessed niche for a chest of drawers in a warm ivory painted plaster wall, open at floor level. Niche opening is tall and narrow, about 94 cm wide by 150 cm high and 50 cm deep, filling 35 percent of image width and 75 percent of height, top at 10 percent, base at 85 percent. Show all four corners, white baseboard along bottom including the recess, natural pale oak flooring, subtle directional sunlight from a window out of frame to the left, faint plant shadows on left wall. Perfectly frontal rectilinear camera, vertical parallel edges. No people, furniture, labels, lines, measurements, overlays or text.

# ☁️ SkyNow — Weather App with API Integration

Weather app: current weather and a 5-day forecast for any city in the world.
Course project: **Web Programming and Design (Frontend)**, Ala-Too International University, group SCA-25A.

## Links
live demo : t https://asemkka.github.io/weather-app/

Figma mockup :https://www.figma.com/proto/aWtqWxOAhlSsFXls7WExNv/dddddd--Community-?node-id=2-44&p=f&t=CVtq1vOTrl5V6jRI-1&scaling=min-zoom&content-scaling=fixed&page-id=0%3A1


Presentation (PDF) : https://drive.google.com/file/d/1oL3Z82THyZuPV8jNyAbQxlOHJHe6kgQS/view?usp=sharing



## Features

- Search any city (the API finds the coordinates)
- Current weather: temperature, "feels like", humidity, wind, description and icon
- 5-day forecast
- °C / °F switch (the choice is remembered)
- "My location" button (geolocation)
- History of the last 6 cities (saved in `localStorage`), click a city to open it again
- City name validation: empty field, too short, only digits
- Clear error messages: no internet, API not responding (10 s timeout), too many requests, city not found, empty result
- "API connected / API unavailable" status badge
- "Copy summary" button
- Responsive layout, browser tab icon (favicon)

## Technologies

- HTML5, CSS3 (Grid, Flexbox, variables)
- JavaScript (ES6+): `fetch`, `async/await`, `AbortController`, `localStorage`, Geolocation API
- API: [Open-Meteo](https://open-meteo.com/) (geocoding and forecast) — free, no key needed

## Installation and launch

1. Download or clone the repository.
2. Open `index.html` in a browser, or use **Live Server** in VS Code.
3. Or run a local server: `python -m http.server 8000` and open http://localhost:8000

An internet connection is needed.

## Project structure

```
weather-app/
├── index.html      # page markup
├── normalize.css   # small CSS reset
├── style.css       # styles and responsive layout
├── script.js       # logic, API, history
└── README.md
```

## How it works (by function)

- `validateCity` — checks the text from the input
- `fetchJson` — `fetch` with `AbortController` (10 s), checks status 429 and other errors
- `findCity` — geocoding: city name to coordinates (`geocoding-api.open-meteo.com`)
- `getWeather` — forecast by coordinates (`api.open-meteo.com`)
- `getErrorMessage` — turns an error into a clear message
- `showCity` / `searchCity` — load data and show it
- `render` — draws the current weather and the forecast, converts °C / °F
- `loadHistory`, `saveHistory`, `renderHistory` — history of cities

## API

- Geocoding: `GET https://geocoding-api.open-meteo.com/v1/search?name=Bishkek&count=1&language=ru`
- Forecast: `GET https://api.open-meteo.com/v1/forecast?latitude=42.87&longitude=74.59&current=...&daily=...&timezone=auto&forecast_days=5`

## Author

Group SCA-25A, Ala-Too International University.

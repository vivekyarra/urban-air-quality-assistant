import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Compass,
  Download,
  MapPin,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Wind,
} from 'lucide-react';
import type {
  AiBriefingResponse,
  AiChatMessage,
  AirQualityReport,
  CityLocation,
  RiskProfile,
} from '@shared/types';
import {
  fetchAiBriefing,
  fetchAirQuality,
  searchCities,
  sendAiChat,
} from './api';
import { AiAssistantPanel } from './components/AiAssistantPanel';
import { AqiGauge } from './components/AqiGauge';
import { CityComparison } from './components/CityComparison';
import { ForecastChart } from './components/ForecastChart';
import { HealthAdvisorPanel } from './components/HealthAdvisorPanel';
import { PollutantGrid } from './components/PollutantGrid';

const PRESET_CITIES: CityLocation[] = [
  {
    id: 'new-delhi',
    name: 'New Delhi',
    country: 'India',
    admin1: 'Delhi',
    latitude: 28.6139,
    longitude: 77.209,
    timezone: 'Asia/Kolkata',
  },
  {
    id: 'london',
    name: 'London',
    country: 'United Kingdom',
    admin1: 'England',
    latitude: 51.5072,
    longitude: -0.1276,
    timezone: 'Europe/London',
  },
  {
    id: 'tokyo',
    name: 'Tokyo',
    country: 'Japan',
    admin1: 'Tokyo',
    latitude: 35.6762,
    longitude: 139.6503,
    timezone: 'Asia/Tokyo',
  },
  {
    id: 'new-york',
    name: 'New York',
    country: 'United States',
    admin1: 'New York',
    latitude: 40.7128,
    longitude: -74.006,
    timezone: 'America/New_York',
  },
];

const PROFILE_NAMES: Record<RiskProfile, string> = {
  general: 'General Public',
  sensitive_respiratory: 'Asthma and Respiratory',
  children_elderly: 'Children and Elderly',
  outdoor_athlete: 'Outdoor Athletes',
  daily_commuter: 'Daily Commuters',
};

/**
 * Root AeroPulse AI Urban Air Quality Assistant application.
 */
export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [selectedCity, setSelectedCity] = useState<CityLocation>(PRESET_CITIES[0]!);
  const [report, setReport] = useState<AirQualityReport | null>(null);
  const [isLoadingReport, setIsLoadingReport] = useState<boolean>(true);
  const [reportError, setReportError] = useState<string | null>(null);

  const [selectedProfile, setSelectedProfile] = useState<RiskProfile>('general');
  const [announcement, setAnnouncement] = useState<string>('');

  // City search combobox state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<CityLocation[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);
  const [highlightedIdx, setHighlightedIdx] = useState<number>(-1);
  const [geoError, setGeoError] = useState<string | null>(null);

  // Pinned comparison state (up to 4 cities)
  const [pinnedReports, setPinnedReports] = useState<AirQualityReport[]>([]);
  const [isPinLoading, setIsPinLoading] = useState<boolean>(false);

  // AI Assistant state
  const [briefing, setBriefing] = useState<AiBriefingResponse | null>(null);
  const [isBriefingLoading, setIsBriefingLoading] = useState<boolean>(false);
  const [briefingError, setBriefingError] = useState<string | null>(null);

  const [chatMessages, setChatMessages] = useState<AiChatMessage[]>([]);
  const [isChatLoading, setIsChatLoading] = useState<boolean>(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const searchAbortRef = useRef<AbortController | null>(null);
  const reportAbortRef = useRef<AbortController | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const loadCityReport = useCallback(async (city: CityLocation) => {
    reportAbortRef.current?.abort();
    const controller = new AbortController();
    reportAbortRef.current = controller;

    setIsLoadingReport(true);
    setReportError(null);

    try {
      const data = await fetchAirQuality(city, controller.signal);
      if (controller.signal.aborted) return;
      setReport(data);
      setBriefing(null);
      setBriefingError(null);
      setChatMessages([]);
      setChatError(null);
      setAnnouncement(
        `Loaded air quality for ${data.location.name}. US AQI is ${Math.round(data.usAqi)}, rated ${data.category.label}.`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setReportError(err instanceof Error ? err.message : 'Unable to fetch air quality data.');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoadingReport(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadCityReport(selectedCity);
    return () => {
      reportAbortRef.current?.abort();
    };
  }, [selectedCity, loadCityReport]);

  // Debounced city search
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setIsDropdownOpen(false);
      setHighlightedIdx(-1);
      return;
    }

    const timer = window.setTimeout(async () => {
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      setIsSearching(true);

      try {
        const results = await searchCities(trimmed, controller.signal);
        if (controller.signal.aborted) return;
        setSearchResults(results);
        setIsDropdownOpen(results.length > 0);
        setHighlightedIdx(results.length > 0 ? 0 : -1);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setSearchResults([]);
        setIsDropdownOpen(false);
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      searchAbortRef.current?.abort();
    };
  }, [searchQuery]);

  const handleSelectCity = (city: CityLocation) => {
    setSelectedCity(city);
    setSearchQuery('');
    setSearchResults([]);
    setIsDropdownOpen(false);
    setHighlightedIdx(-1);
    setGeoError(null);
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!isDropdownOpen || searchResults.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % searchResults.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIdx((prev) => (prev - 1 + searchResults.length) % searchResults.length);
    } else if (event.key === 'Enter' && highlightedIdx >= 0) {
      event.preventDefault();
      const chosen = searchResults[highlightedIdx];
      if (chosen) {
        handleSelectCity(chosen);
      }
    } else if (event.key === 'Escape') {
      setIsDropdownOpen(false);
      setHighlightedIdx(-1);
    }
  };

  const handleUseMyLocation = () => {
    setGeoError(null);
    if (!('geolocation' in navigator)) {
      setGeoError('Geolocation is not supported by your browser. Please search for a city instead.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const myCity: CityLocation = {
          id: `geo-${position.coords.latitude.toFixed(2)}-${position.coords.longitude.toFixed(2)}`,
          name: 'My Location',
          country: 'Current Coordinates',
          latitude: Number(position.coords.latitude.toFixed(4)),
          longitude: Number(position.coords.longitude.toFixed(4)),
        };
        handleSelectCity(myCity);
      },
      () => {
        setGeoError('Location access was denied or unavailable. Showing selected city instead.');
      },
      { timeout: 8000 }
    );
  };

  const handleSelectProfile = (profile: RiskProfile) => {
    setSelectedProfile(profile);
    setAnnouncement(`Health advisory profile changed to ${PROFILE_NAMES[profile]}.`);
  };

  const handlePinCurrent = async () => {
    if (!report || pinnedReports.length >= 4) return;
    if (pinnedReports.some((p) => p.location.id === report.location.id)) return;
    setIsPinLoading(true);
    try {
      setPinnedReports((prev) => [...prev, report]);
      setAnnouncement(`Pinned ${report.location.name} to city comparison.`);
    } finally {
      setIsPinLoading(false);
    }
  };

  const handleUnpinCity = (cityId: string) => {
    setPinnedReports((prev) => prev.filter((item) => item.location.id !== cityId));
  };

  const handleExportReport = () => {
    if (!report) return;

    const payload = {
      exportedAt: new Date().toISOString(),
      standard: 'US EPA AQI & WHO 2021 Air Quality Guidelines',
      activeRiskProfile: selectedProfile,
      location: report.location,
      timestamp: report.timestamp,
      source: report.source,
      usAqi: report.usAqi,
      europeanAqi: report.europeanAqi,
      category: report.category,
      dominantPollutant: report.dominantPollutant,
      uvIndex: report.uvIndex,
      bestOutdoorWindow: report.bestOutdoorWindow,
      pollutants: report.pollutants,
      advisories: report.advisories,
      hourlyForecast: report.hourlyForecast,
    };

    const citySlug =
      report.location.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'city';
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const objectUrl = URL.createObjectURL(blob);

    try {
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `aeropulse-${citySlug}-aqi-report.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setAnnouncement(`Exported JSON air quality report for ${report.location.name}.`);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const handleGenerateBriefing = async () => {
    if (!report) return;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;

    setIsBriefingLoading(true);
    setBriefingError(null);
    try {
      const result = await fetchAiBriefing(report, selectedProfile, controller.signal);
      if (controller.signal.aborted) return;
      setBriefing(result);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setBriefingError(err instanceof Error ? err.message : 'Failed to generate AI briefing.');
    } finally {
      if (!controller.signal.aborted) {
        setIsBriefingLoading(false);
      }
    }
  };

  const handleSendChatMessage = async (text: string) => {
    if (!report) return;
    const userMsg: AiChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };

    const history = chatMessages.map((m) => ({ role: m.role, content: m.content }));
    setChatMessages((prev) => [...prev, userMsg]);
    setIsChatLoading(true);
    setChatError(null);

    try {
      const response = await sendAiChat({
        message: text,
        profile: selectedProfile,
        report,
        history,
      });

      const assistantMsg: AiChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: response.reply,
        timestamp: response.generatedAt,
        provider: response.provider,
      };
      setChatMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach AeroPulse AI.');
    } finally {
      setIsChatLoading(false);
    }
  };

  const activeCityId = report?.location.id ?? selectedCity.id;
  const canPinCurrent =
    Boolean(report) &&
    pinnedReports.length < 4 &&
    !pinnedReports.some((item) => item.location.id === activeCityId);

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Screen-reader polite status announcer */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <header className="app-header">
        <div className="container header-inner">
          <div className="header-top">
            <div className="brand">
              <span className="brand-icon" aria-hidden="true">
                <Wind size={22} />
              </span>
              <div>
                <h1 className="brand-title">AeroPulse AI</h1>
                <p className="brand-subtitle">Urban Air Quality &amp; Health Intelligence</p>
              </div>
            </div>

            <div className="header-controls">
              <button
                type="button"
                className="btn"
                onClick={handleExportReport}
                disabled={!report}
              >
                <Download size={15} aria-hidden="true" />
                Export Report (JSON)
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => void loadCityReport(selectedCity)}
                disabled={isLoadingReport}
              >
                <RefreshCw size={15} aria-hidden="true" />
                Refresh
              </button>
              <button
                type="button"
                className="btn"
                aria-label={theme === 'light' ? 'Switch to dark high-contrast theme' : 'Switch to light theme'}
                onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              >
                {theme === 'light' ? <Moon size={15} aria-hidden="true" /> : <Sun size={15} aria-hidden="true" />}
                {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
              </button>
            </div>
          </div>

          <div className="search-bar-row">
            <div className="combobox-wrapper">
              <label htmlFor="city-search-input" className="sr-only">
                Search for a city
              </label>
              <div className="search-input-group">
                <Search size={16} className="search-input-icon" aria-hidden="true" />
                <input
                  id="city-search-input"
                  type="text"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={isDropdownOpen}
                  aria-controls="city-search-listbox"
                  aria-activedescendant={
                    highlightedIdx >= 0 && searchResults[highlightedIdx]
                      ? `city-option-${searchResults[highlightedIdx]!.id}`
                      : undefined
                  }
                  className="search-input"
                  placeholder={isSearching ? 'Searching cities...' : 'Search city (e.g., Paris, Seoul, Nairobi)...'}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                />
              </div>

              {isDropdownOpen && searchResults.length > 0 && (
                <ul id="city-search-listbox" role="listbox" className="combobox-listbox">
                  {searchResults.map((city, idx) => (
                    <li
                      key={city.id}
                      id={`city-option-${city.id}`}
                      role="option"
                      aria-selected={idx === highlightedIdx}
                      className="combobox-option"
                      onMouseDown={() => handleSelectCity(city)}
                    >
                      <span>
                        <strong>{city.name}</strong>
                        {city.admin1 ? `, ${city.admin1}` : ''}
                      </span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{city.country}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="preset-row" role="group" aria-label="Quick city presets and geolocation">
              <button type="button" className="btn btn-chip" onClick={handleUseMyLocation}>
                <Compass size={14} aria-hidden="true" />
                Use My Location
              </button>
              {PRESET_CITIES.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="btn btn-chip"
                  aria-pressed={selectedCity.id === preset.id}
                  onClick={() => handleSelectCity(preset)}
                >
                  <MapPin size={13} aria-hidden="true" />
                  {preset.name}
                </button>
              ))}
            </div>
          </div>

          {geoError && (
            <div role="alert" className="alert-banner" style={{ marginBottom: 0 }}>
              <span>{geoError}</span>
            </div>
          )}
        </div>
      </header>

      <main id="main-content" className="main-content">
        <div className="container">
          {reportError && (
            <div role="alert" className="alert-banner">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertCircle size={18} aria-hidden="true" />
                <span>{reportError}</span>
              </div>
              <button type="button" className="btn btn-chip" onClick={() => void loadCityReport(selectedCity)}>
                Retry
              </button>
            </div>
          )}

          {isLoadingReport && !report ? (
            <div className="dashboard-grid" aria-busy="true" aria-label="Loading air quality dashboard">
              <div className="card skeleton" style={{ height: 320 }} />
              <div className="card skeleton" style={{ height: 320 }} />
              <div className="card skeleton span-full" style={{ height: 220 }} />
            </div>
          ) : report ? (
            <div className="dashboard-grid">
              <AqiGauge report={report} />

              <ForecastChart
                hourlyForecast={report.hourlyForecast}
                bestOutdoorWindow={report.bestOutdoorWindow}
              />

              <PollutantGrid pollutants={report.pollutants} />

              <HealthAdvisorPanel
                advisories={report.advisories}
                selectedProfile={selectedProfile}
                onSelectProfile={handleSelectProfile}
              />

              <CityComparison
                pinnedReports={pinnedReports}
                activeCityId={activeCityId}
                canPinCurrent={canPinCurrent}
                isLoadingPin={isPinLoading}
                onPinCurrent={() => void handlePinCurrent()}
                onUnpinCity={handleUnpinCity}
                onSwitchCity={handleSelectCity}
              />

              <AiAssistantPanel
                briefing={briefing}
                isBriefingLoading={isBriefingLoading}
                briefingError={briefingError}
                onGenerateBriefing={() => void handleGenerateBriefing()}
                messages={chatMessages}
                isChatLoading={isChatLoading}
                chatError={chatError}
                onSendMessage={(msg) => void handleSendChatMessage(msg)}
              />
            </div>
          ) : null}
        </div>
      </main>

      <footer className="app-footer">
        <div className="container footer-inner">
          <span>AeroPulse AI — Urban Air Quality Assistant</span>
          <span>Data: Open-Meteo Air Quality &amp; WHO 2021 Guidelines • WCAG 2.1 AA Accessible</span>
        </div>
      </footer>
    </div>
  );
}

export default App;

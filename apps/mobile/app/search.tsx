import { SearchPane } from '../src/components/esprit/SearchPane';

// Deep links keep this route; the content lives in Esprit → Recherche
// (Story 15.2).
export default function SearchScreen() {
  return <SearchPane autoFocus />;
}

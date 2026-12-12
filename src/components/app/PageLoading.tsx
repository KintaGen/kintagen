// Shown (also in the server HTML) while a page that runs only in the browser is loading.
const PageLoading: React.FC = () => (
  <div className="flex items-center justify-center py-24 text-sm text-gray-500" role="status" aria-live="polite">
    <span className="mr-3 h-4 w-4 animate-spin rounded-full border-2 border-gray-600 border-t-purple-400" aria-hidden="true" />
    Loading…
  </div>
);

export default PageLoading;

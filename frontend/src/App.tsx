  import { useEffect } from 'react';
  import { useThemeStore } from './store/theme.store';
  import { AppRouter } from './routes';
  import { Toaster } from 'sonner';
  import {queryClient} from "@/lib/queryClient.ts";
  import {QueryClientProvider} from "@tanstack/react-query";
  import { SessionWarning } from '@/features/auth/components/SessionWarning';

  function App() {
    const { theme } = useThemeStore();

    useEffect(() => {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }, [theme]);

      return (
          <QueryClientProvider client={queryClient}>
              <AppRouter />
              <SessionWarning />
              <Toaster position="top-right" richColors />
          </QueryClientProvider>
      );
  }

  export default App;

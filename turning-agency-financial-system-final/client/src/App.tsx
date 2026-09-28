import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { trpc } from "./lib/trpc";
import Home from "./pages/Home";
import Login from "./pages/Login";

function Gate() {
  const me = trpc.auth.me.useQuery();

  if (me.isLoading) {
    return (
      <div className="login-shell">
        <p className="muted-line">Loading…</p>
      </div>
    );
  }

  if (!me.data) {
    return <Login />;
  }

  return <Home />;
}

function App() {
  return (
    <ErrorBoundary>
      <TooltipProvider>
        <Toaster />
        <Switch>
          <Route path="/" component={Gate} />
          <Route path="/404" component={NotFound} />
          <Route component={NotFound} />
        </Switch>
      </TooltipProvider>
    </ErrorBoundary>
  );
}

export default App;

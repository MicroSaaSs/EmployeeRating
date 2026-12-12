import React from "react";
import Routes from "./Routes";
import AdminApp from "./admin/AdminApp";
import "./admin/admin.css";

const App: React.FC = () => {
  return import.meta.env.VITE_EPRORATE_ADMIN === "true" ? <AdminApp /> : <Routes />;
};

export default App;

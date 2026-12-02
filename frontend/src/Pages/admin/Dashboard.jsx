import { useEffect, useState } from "react";
import { useNavigate, useOutlet, Link } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import { IoMdMenu, IoIosAddCircleOutline } from "react-icons/io";
import axiosInstance, {
  clearAccessToken,
  ensureAccessToken,
} from "../../utils/axiosInstance";
import Sidebar from "./Sidebar";

const Dashboard = () => {
  const navigate = useNavigate();
  const outlet = useOutlet();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [adminData, setAdminData] = useState(null);
  const [showSidebar, setShowSidebar] = useState(false);
  const [stats, setStats] = useState({
    blogs: 0,
    subscribers: 0,
    categories: 0,
  });

  const toggleSidebar = () => setShowSidebar((prev) => !prev);
  const closeSidebar = () => setShowSidebar(false);

  useEffect(() => {
    const loadAdminData = async () => {
      try {
        await ensureAccessToken();
        const response = await axiosInstance.get("/admin");
        if (response.data?.success) {
          setAdminData(response.data.admin);
          setIsAuthenticated(true);

          const [blogsRes, emailsRes, categoriesRes] = await Promise.allSettled([
            axiosInstance.get("/blog"),
            axiosInstance.get("/email"),
            axiosInstance.get("/category"),
          ]);

          setStats({
            blogs:
              blogsRes.status === "fulfilled"
                ? blogsRes.value.data?.blogs?.length || 0
                : 0,
            subscribers:
              emailsRes.status === "fulfilled"
                ? emailsRes.value.data?.emails?.length || 0
                : 0,
            categories:
              categoriesRes.status === "fulfilled"
                ? categoriesRes.value.data?.categories?.length || 0
                : 0,
          });
        } else {
          clearAccessToken();
          navigate("/login");
        }
      } catch {
        clearAccessToken();
        navigate("/login");
      } finally {
        setIsLoading(false);
      }
    };
    loadAdminData();
  }, [navigate]);

  if (isLoading || !isAuthenticated || !adminData) return null;

  return (
    <div className="flex relative min-h-dvh">
      <ToastContainer />

      <div className="hidden md:block">
        <Sidebar />
      </div>

      <div
        onClick={closeSidebar}
        className={`fixed inset-0 z-40 md:hidden transition-opacity duration-300 ${
          showSidebar
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      />

      <div
        className={`fixed top-0 left-0 w-72 sm:w-80 max-w-[85vw] h-full bg-light-green shadow-lg z-50 md:hidden transform transition-transform duration-300 ease-in-out ${
          showSidebar ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar closeSidebar={closeSidebar} />
      </div>

      <div className="flex flex-col w-full">
        <div className="flex items-center justify-between w-full h-16 md:h-[80px] px-4 border-b border-bangladesh-green md:px-8 bg-white">
          <div className="flex items-center gap-3">
            <button
              className="block md:hidden text-2xl cursor-pointer"
              onClick={toggleSidebar}
              aria-label="Toggle Sidebar"
            >
              <IoMdMenu className="text-bangladesh-green" />
            </button>
            <div className="hidden sm:block">
              <p className="text-xs uppercase tracking-wider text-gray-400 font-medium">
                Admin Workspace
              </p>
              <p className="text-sm font-semibold text-gray-700">
                Welcome back,{" "}
                <span className="text-bangladesh-green">
                  {adminData.username}
                </span>
              </p>
            </div>
          </div>

          <img
            src={adminData.authorImg}
            alt="profile"
            className="rounded-full object-cover border border-bangladesh-green ml-auto w-10 h-10 md:w-[45px] md:h-[45px]"
          />
        </div>

        <div className="flex-1">
          {outlet || (
            <div className="pt-4 px-4 sm:pt-10 sm:px-14 max-w-5xl pb-4 sm:pb-8">
              <div className="bg-light-green border border-bangladesh-green rounded-lg p-4 sm:p-8 shadow-greenn flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-bangladesh-green">
                    NuBlog Dashboard
                  </p>
                  <h1 className="text-xl sm:text-3xl font-semibold text-gray-800 mt-1">
                    Welcome back, {adminData.username}
                  </h1>
                  <p className="text-xs sm:text-sm text-gray-600 mt-1.5 sm:mt-2 max-w-xl">
                    Publish new articles, organize your categories, and manage
                    your newsletter subscribers from one place.
                  </p>
                </div>
                <Link
                  to="/dashboard/add-post"
                  className="inline-flex items-center justify-center gap-2 bg-bangladesh-green text-white text-sm font-medium px-5 py-2 sm:py-2.5 rounded shadow hover:bg-bangladesh-green/90 whitespace-nowrap"
                >
                  <IoIosAddCircleOutline className="w-5 h-5" />
                  <span>Write New Post</span>
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-5 mt-4 sm:mt-8">
                <Link
                  to="/dashboard/posts"
                  className="bg-white border border-gray-300 hover:border-bangladesh-green rounded-lg p-3.5 sm:p-5 shadow-sm transition"
                >
                  <p className="text-xs uppercase tracking-wider text-gray-500 font-medium">
                    Published Blogs
                  </p>
                  <p className="text-2xl sm:text-3xl font-semibold text-bangladesh-green mt-1 sm:mt-2">
                    {stats.blogs}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5 sm:mt-1">
                    View and manage all posts
                  </p>
                </Link>

                <Link
                  to="/dashboard/subscribers"
                  className="bg-white border border-gray-300 hover:border-bangladesh-green rounded-lg p-3.5 sm:p-5 shadow-sm transition"
                >
                  <p className="text-xs uppercase tracking-wider text-gray-500 font-medium">
                    Subscribers
                  </p>
                  <p className="text-2xl sm:text-3xl font-semibold text-bangladesh-green mt-1 sm:mt-2">
                    {stats.subscribers}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5 sm:mt-1">
                    Active newsletter recipients
                  </p>
                </Link>

                <Link
                  to="/dashboard/categories"
                  className="bg-white border border-gray-300 hover:border-bangladesh-green rounded-lg p-3.5 sm:p-5 shadow-sm transition"
                >
                  <p className="text-xs uppercase tracking-wider text-gray-500 font-medium">
                    Categories
                  </p>
                  <p className="text-2xl sm:text-3xl font-semibold text-bangladesh-green mt-1 sm:mt-2">
                    {stats.categories}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5 sm:mt-1">
                    Organize blog topics
                  </p>
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
import streamlit as st
from frontend.utils import ss, set_ss, get_client


def render():
    st.markdown("""
        <style>
            .admin-header {
                color: #22E06B;
                font-weight: 700;
                margin-bottom: 2rem;
            }
            .stat-box {
                background-color: #05080A;
                border: 1px solid #22E06B;
                border-radius: 8px;
                padding: 20px;
                text-align: center;
                margin-bottom: 2rem;
            }
            .stat-box h3 {
                color: white;
                margin: 0;
            }
            .stat-box h1 {
                color: #22E06B;
                margin: 0;
                font-size: 3rem;
            }
        </style>
    """, unsafe_allow_html=True)

    client = get_client()

    if not ss("is_admin", False):
        st.markdown("<h2 class='admin-header'>Admin Login</h2>", unsafe_allow_html=True)
        pwd = st.text_input("Password", type="password", placeholder="Enter admin password")

        if st.button("Login", type="primary"):
            try:
                client.admin_login(pwd)
                set_ss("is_admin", True)
                set_ss("admin_password", pwd)
                st.rerun()
            except Exception:
                st.error("Invalid password. Please try again.")
        st.stop()

    # Logged in Dashboard
    colA, colB = st.columns([8, 2])
    with colA:
        st.markdown("<h2 class='admin-header'>Admin Dashboard</h2>", unsafe_allow_html=True)
    with colB:
        if st.button("Logout", use_container_width=True):
            set_ss("is_admin", False)
            set_ss("admin_password", "")
            st.rerun()

    try:
        admin_pwd = ss("admin_password", "")
        data = client.admin_dashboard(admin_pwd)
        projects = data.get("projects", [])

        st.markdown(f"""
            <div class="stat-box">
                <h3>Total Website Building Requests Till Date</h3>
                <h1>{data.get('total_requests', len(projects))}</h1>
            </div>
        """, unsafe_allow_html=True)

        st.markdown("### Customer Requests")
        if not projects:
            st.info("No requests received yet.")

        for p in projects:
            pid = p["id"]
            with st.expander(f"Request #{pid} - {p['name']} (Date: {p['created_at']})"):
                st.markdown("#### 📄 Raw Input from Customer")
                st.info(p["raw_text"] if p.get("raw_text") else "No raw input provided.")

                if p.get("artifact_types"):
                    st.markdown("#### 📦 Final JSON / ZIP Files")
                    try:
                        zip_bytes = client.admin_export_zip(pid, admin_pwd)
                        st.download_button(
                            label=f"Download ZIP for Request #{pid}",
                            data=zip_bytes,
                            file_name=f"Customer_Request_{pid}_Files.zip",
                            mime="application/zip",
                            key=f"zip_{pid}",
                            type="primary",
                        )
                    except Exception as ze:
                        st.error(f"Could not build ZIP: {ze}")
                else:
                    st.warning("No artifacts generated yet for this request.")

    except Exception as e:
        st.error(f"Failed to load dashboard data: {e}")


render()

from django.urls import path
from rest_framework.authtoken.views import obtain_auth_token
from .views import DatasetListCreateView, approve_and_analyze_view

urlpatterns = [
    path("auth/token/", obtain_auth_token, name="api_token_auth"),
    path("datasets/", DatasetListCreateView.as_view(), name="dataset_list_create"),
    path("datasets/<int:pk>/approve/", approve_and_analyze_view, name="dataset_approve"),
]
